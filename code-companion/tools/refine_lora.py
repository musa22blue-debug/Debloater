#!/usr/bin/env python3
"""Refine AI 6 - genuine LoRA / QLoRA adapter trainer.

This script is started by the Code Companion desktop backend (refine_train_start).
It reads only the files in its own job folder:

    <job>/config.json   training settings and the base model name or local path
    <job>/train.jsonl   chat examples: {"messages": [{"role": ..., "content": ...}]}
    <job>/val.jsonl     optional validation examples in the same format

and writes:

    <job>/status.json   live state read by the app (step, loss, eval loss, percent)
    <job>/train.log     progress lines
    <job>/adapter/      the trained LoRA adapter and checkpoints

The base model weights are never changed. The adapter is a separate set of weights
that must be served by a compatible runtime (merge it, or load it with PEFT).

Requires Python 3.9+ and the packages torch, transformers, peft and datasets
(plus bitsandbytes for QLoRA on a CUDA GPU). Missing packages are reported
honestly in status.json; nothing is installed automatically.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import os
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

REQUIRED = ("torch", "transformers", "peft", "datasets")

DEFAULTS = {
    "method": "lora",
    "epochs": 1.0,
    "learningRate": 0.0002,
    "loraRank": 8,
    "loraAlpha": 16,
    "loraDropout": 0.05,
    "maxSeqLen": 512,
    "batchSize": 1,
    "gradAccum": 8,
    "saveSteps": 50,
    "evalSteps": 50,
    "seed": 42,
}

LIMITS = {
    "epochs": (0.01, 20.0),
    "learningRate": (1e-7, 1e-2),
    "loraRank": (1, 256),
    "loraAlpha": (1, 512),
    "loraDropout": (0.0, 0.5),
    "maxSeqLen": (64, 8192),
    "batchSize": (1, 64),
    "gradAccum": (1, 256),
    "saveSteps": (1, 100000),
    "evalSteps": (1, 100000),
    "seed": (0, 2**31 - 1),
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def write_status(job_dir: Path, status: dict) -> None:
    """Write status.json atomically so the app never reads a half-written file."""
    status = dict(status)
    status["updatedAt"] = now_iso()
    tmp = job_dir / "status.json.tmp"
    final = job_dir / "status.json"
    tmp.write_text(json.dumps(status, indent=2), encoding="utf-8")
    os.replace(tmp, final)


def read_jsonl(path: Path) -> list:
    rows = []
    if not path.exists():
        return rows
    with path.open("r", encoding="utf-8") as handle:
        for line_no, raw in enumerate(handle, 1):
            line = raw.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Line {line_no} is not valid JSON: {exc}") from exc
            messages = obj.get("messages") if isinstance(obj, dict) else None
            if not isinstance(messages, list) or not messages:
                raise ValueError(f"Line {line_no} has no messages list.")
            for msg in messages:
                if not isinstance(msg, dict):
                    raise ValueError(f"Line {line_no} has a message that is not an object.")
                if msg.get("role") not in ("system", "user", "assistant"):
                    raise ValueError(f"Line {line_no} has an unknown role: {msg.get('role')!r}.")
                content = msg.get("content")
                if not isinstance(content, str) or not content.strip():
                    raise ValueError(f"Line {line_no} has an empty message.")
            rows.append({"messages": messages})
    return rows


def load_config(job_dir: Path) -> dict:
    path = job_dir / "config.json"
    if not path.exists():
        raise ValueError("config.json is missing from the job folder.")
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("config.json must hold an object.")
    base_model = raw.get("baseModel")
    if not isinstance(base_model, str) or not base_model.strip():
        raise ValueError("baseModel is required. Use a Hugging Face model id or a local folder.")
    config = dict(DEFAULTS)
    for key, value in raw.items():
        if key in DEFAULTS or key == "baseModel":
            config[key] = value
    config["baseModel"] = base_model.strip()
    method = str(config.get("method") or "lora").lower()
    if method not in ("lora", "qlora"):
        raise ValueError("method must be 'lora' or 'qlora'.")
    config["method"] = method
    for key, (low, high) in LIMITS.items():
        value = config.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{key} must be a number.")
        if not math.isfinite(float(value)) or value < low or value > high:
            raise ValueError(f"{key} must be between {low} and {high}.")
    config["seed"] = int(config["seed"])
    config["batchSize"] = int(config["batchSize"])
    config["gradAccum"] = int(config["gradAccum"])
    config["loraRank"] = int(config["loraRank"])
    config["loraAlpha"] = int(config["loraAlpha"])
    config["maxSeqLen"] = int(config["maxSeqLen"])
    config["saveSteps"] = int(config["saveSteps"])
    config["evalSteps"] = int(config["evalSteps"])
    config["epochs"] = float(config["epochs"])
    config["learningRate"] = float(config["learningRate"])
    config["loraDropout"] = float(config["loraDropout"])
    return config


def missing_packages(names) -> list:
    return [name for name in names if importlib.util.find_spec(name) is None]


def estimate_steps(config: dict, train_count: int) -> int:
    per_epoch = math.ceil(train_count / max(1, config["batchSize"] * config["gradAccum"]))
    return max(1, int(math.ceil(per_epoch * config["epochs"])))


def prepare(job_dir: Path):
    config = load_config(job_dir)
    train = read_jsonl(job_dir / "train.jsonl")
    val = read_jsonl(job_dir / "val.jsonl")
    if not train:
        raise ValueError("train.jsonl has no valid examples.")
    return config, train, val


def dry_run(job_dir: Path) -> int:
    try:
        config, train, val = prepare(job_dir)
    except Exception as exc:  # noqa: BLE001 - report the real cause and fail
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1
    summary = {
        "ok": True,
        "dryRun": True,
        "baseModel": config["baseModel"],
        "method": config["method"],
        "trainExamples": len(train),
        "valExamples": len(val),
        "estimatedSteps": estimate_steps(config, len(train)),
        "config": {key: value for key, value in config.items() if key != "baseModel"},
        "missingPackages": missing_packages(REQUIRED + (("bitsandbytes",) if config["method"] == "qlora" else ())),
    }
    print(json.dumps(summary, indent=2))
    return 0


def find_checkpoint(adapter_dir: Path):
    """Return the newest checkpoint folder so an interrupted job can continue."""
    if not adapter_dir.exists():
        return None
    best = None
    best_step = -1
    for child in adapter_dir.iterdir():
        if child.is_dir() and child.name.startswith("checkpoint-"):
            try:
                step = int(child.name.split("-", 1)[1])
            except ValueError:
                continue
            if step > best_step:
                best, best_step = child, step
    return best


def build_tokenizer_and_model(config, adapter_dir: Path, log):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    base_model = config["baseModel"]
    method = config["method"]

    if method == "qlora":
        if not torch.cuda.is_available():
            raise RuntimeError(
                "QLoRA needs a CUDA GPU. No CUDA GPU was found. Use LoRA on CPU, "
                "or run this job on a CUDA machine."
            )
        from transformers import BitsAndBytesConfig

        quant = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=torch.float16,
            bnb_4bit_use_double_quant=True,
        )
        model = AutoModelForCausalLM.from_pretrained(base_model, quantization_config=quant, device_map="auto")
    else:
        model = AutoModelForCausalLM.from_pretrained(base_model)

    tokenizer = AutoTokenizer.from_pretrained(base_model)
    if tokenizer.pad_token is None:
        if tokenizer.eos_token is None:
            raise RuntimeError("This tokenizer has no pad or end token. Choose another base model.")
        tokenizer.pad_token = tokenizer.eos_token

    if method == "qlora":
        from peft import prepare_model_for_kbit_training

        model = prepare_model_for_kbit_training(model)

    from peft import LoraConfig, get_peft_model

    lora = LoraConfig(
        r=config["loraRank"],
        lora_alpha=config["loraAlpha"],
        lora_dropout=config["loraDropout"],
        bias="none",
        task_type="CAUSAL_LM",
        target_modules="all-linear",
    )
    model = get_peft_model(model, lora)
    trainable = sum(param.numel() for param in model.parameters() if param.requires_grad)
    total = sum(param.numel() for param in model.parameters())
    log(f"LoRA adapter ready: {trainable:,} trainable parameters of {total:,} ({100.0 * trainable / max(1, total):.2f}%).")
    return tokenizer, model


def format_messages(tokenizer, messages: list) -> str:
    if getattr(tokenizer, "chat_template", None):
        try:
            return tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False)
        except Exception:  # noqa: BLE001 - fall back to a plain transcript
            pass
    lines = []
    for msg in messages:
        lines.append(f"{msg['role']}:\n{msg['content']}")
    return "\n\n".join(lines) + "\n"


def train(job_dir: Path, config: dict, train_rows: list, val_rows: list) -> int:
    adapter_dir = job_dir / "adapter"
    adapter_dir.mkdir(parents=True, exist_ok=True)
    cancel_file = job_dir / "cancel"
    log_path = job_dir / "train.log"

    def log(message: str) -> None:
        line = f"[{now_iso()}] {message}"
        print(line, flush=True)
        try:
            with log_path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")
        except OSError:
            pass

    state = {
        "state": "running",
        "step": 0,
        "totalSteps": estimate_steps(config, len(train_rows)),
        "epoch": 0.0,
        "loss": None,
        "evalLoss": None,
        "percent": 0.0,
        "message": "Starting training.",
        "outputDir": None,
    }

    if cancel_file.exists():
        state.update({"state": "cancelled", "message": "Cancelled before training started."})
        write_status(job_dir, state)
        log(state["message"])
        return 0

    needed = list(REQUIRED) + (["bitsandbytes"] if config["method"] == "qlora" else [])
    missing = missing_packages(needed)
    if missing:
        message = (
            "Missing Python packages: "
            + ", ".join(missing)
            + ". Install them with: pip install torch transformers peft datasets accelerate"
            + (" bitsandbytes" if config["method"] == "qlora" else "")
            + "."
        )
        state.update({"state": "failed", "message": message})
        write_status(job_dir, state)
        log(message)
        return 2

    write_status(job_dir, {**state, "message": "Loading the base model and tokenizer."})
    log(f"Loading {config['baseModel']} with method {config['method']}.")
    started = time.time()

    try:
        import datasets
        import torch
        from peft import PeftModel  # noqa: F401 - confirms peft is usable
        from transformers import (
            DataCollatorForSeq2Seq,
            Trainer,
            TrainerCallback,
            TrainingArguments,
        )

        torch.manual_seed(config["seed"])
        tokenizer, model = build_tokenizer_and_model(config, adapter_dir, log)

        def tokenize(example):
            text = format_messages(tokenizer, example["messages"])
            encoded = tokenizer(text, truncation=True, max_length=config["maxSeqLen"], padding=False)
            encoded["labels"] = list(encoded["input_ids"])
            return encoded

        train_ds = datasets.Dataset.from_list(train_rows).map(tokenize, remove_columns=["messages"], desc="Tokenising train")
        val_ds = None
        if val_rows:
            val_ds = datasets.Dataset.from_list(val_rows).map(tokenize, remove_columns=["messages"], desc="Tokenising validation")

        collator = DataCollatorForSeq2Seq(
            tokenizer, model=model, padding=True, label_pad_token_id=-100, return_tensors="pt", pad_to_multiple_of=8
        )

        class StatusCallback(TrainerCallback):
            def __init__(self):
                self.latest_loss = None
                self.latest_eval = None
                self.cancelled = False

            def _write(self, status_obj, message: str):
                total = max(1, int(getattr(status_obj, "max_steps", 0) or state["totalSteps"]))
                step = int(getattr(status_obj, "global_step", 0) or 0)
                percent = round(min(100.0, 100.0 * step / total), 1)
                write_status(job_dir, {
                    "state": "running",
                    "step": step,
                    "totalSteps": total,
                    "epoch": round(float(getattr(status_obj, "epoch", 0.0) or 0.0), 3),
                    "loss": self.latest_loss,
                    "evalLoss": self.latest_eval,
                    "percent": percent,
                    "message": message,
                    "outputDir": None,
                })

            def _check_cancel(self, control):
                if cancel_file.exists() and not self.cancelled:
                    self.cancelled = True
                    control.should_training_stop = True
                    log("Cancel requested. Stopping after this step and keeping checkpoints.")
                return self.cancelled

            def on_train_begin(self, args, status_obj, control, **kwargs):
                self._write(status_obj, "Training started.")
                self._check_cancel(control)

            def on_step_end(self, args, status_obj, control, **kwargs):
                self._check_cancel(control)

            def on_log(self, args, status_obj, control, logs=None, **kwargs):
                logs = logs or {}
                if "loss" in logs and logs["loss"] is not None:
                    self.latest_loss = round(float(logs["loss"]), 5)
                self._write(status_obj, f"Step {int(getattr(status_obj, 'global_step', 0))} of {int(getattr(status_obj, 'max_steps', state['totalSteps']))}.")
                log(f"step={getattr(status_obj, 'global_step', 0)} loss={logs.get('loss')} lr={logs.get('learning_rate')}")

            def on_evaluate(self, args, status_obj, control, metrics=None, **kwargs):
                metrics = metrics or {}
                if "eval_loss" in metrics and metrics["eval_loss"] is not None:
                    self.latest_eval = round(float(metrics["eval_loss"]), 5)
                self._write(status_obj, "Validation pass finished.")
                log(f"eval_loss={metrics.get('eval_loss')}")

        has_eval = val_ds is not None and len(val_ds) > 0
        arg_kwargs = dict(
            output_dir=str(adapter_dir),
            overwrite_output_dir=False,
            per_device_train_batch_size=config["batchSize"],
            gradient_accumulation_steps=config["gradAccum"],
            learning_rate=config["learningRate"],
            num_train_epochs=config["epochs"],
            logging_strategy="steps",
            logging_steps=1,
            logging_first_step=True,
            save_strategy="steps",
            save_steps=config["saveSteps"],
            save_total_limit=2,
            seed=config["seed"],
            data_seed=config["seed"],
            report_to=[],
            remove_unused_columns=False,
            dataloader_pin_memory=False,
            eval_steps=config["evalSteps"] if has_eval else None,
            do_eval=has_eval,
        )
        try:
            args = TrainingArguments(eval_strategy="steps" if has_eval else "no", **arg_kwargs)
        except TypeError:
            args = TrainingArguments(evaluation_strategy="steps" if has_eval else "no", **arg_kwargs)

        trainer_kwargs = dict(
            model=model,
            args=args,
            train_dataset=train_ds,
            eval_dataset=val_ds if has_eval else None,
            data_collator=collator,
            callbacks=[StatusCallback()],
        )
        try:
            trainer = Trainer(**trainer_kwargs, processing_class=tokenizer)
        except TypeError:
            trainer = Trainer(**trainer_kwargs, tokenizer=tokenizer)

        resume = find_checkpoint(adapter_dir)
        if resume is not None:
            log(f"Resuming from {resume.name}.")
        result = trainer.train(resume_from_checkpoint=str(resume) if resume is not None else None)

        callback = next((cb for cb in trainer.callback_handler.callbacks if isinstance(cb, StatusCallback)), None)
        if callback is not None and callback.cancelled:
            metrics = result.metrics if hasattr(result, "metrics") else {}
            state.update({
                "state": "cancelled",
                "step": int(trainer.state.global_step or 0),
                "totalSteps": int(trainer.state.max_steps or state["totalSteps"]),
                "epoch": round(float(trainer.state.epoch or 0.0), 3),
                "loss": callback.latest_loss,
                "evalLoss": callback.latest_eval,
                "percent": round(min(100.0, 100.0 * float(trainer.state.global_step or 0) / max(1, int(trainer.state.max_steps or state["totalSteps"]))), 1),
                "message": "Cancelled by user. Checkpoints are kept and the next run resumes from them.",
                "outputDir": None,
                "trainRuntimeSeconds": round(time.time() - started, 1),
                "trainLoss": metrics.get("train_loss"),
            })
            write_status(job_dir, state)
            log(state["message"])
            return 0

        trainer.model.save_pretrained(str(adapter_dir))
        tokenizer.save_pretrained(str(adapter_dir))
        eval_loss = None
        if has_eval:
            try:
                eval_metrics = trainer.evaluate()
                eval_loss = round(float(eval_metrics.get("eval_loss")), 5) if eval_metrics.get("eval_loss") is not None else None
            except Exception as exc:  # noqa: BLE001 - training succeeded; report eval honestly
                log(f"Final validation failed: {exc}")
        train_metrics = result.metrics if hasattr(result, "metrics") else {}
        state.update({
            "state": "completed",
            "step": int(trainer.state.global_step or state["totalSteps"]),
            "totalSteps": int(trainer.state.max_steps or state["totalSteps"]),
            "epoch": round(float(trainer.state.epoch or config["epochs"]), 3),
            "loss": callback.latest_loss if callback else None,
            "evalLoss": eval_loss,
            "percent": 100.0,
            "message": "Training complete. The adapter is saved in the adapter folder.",
            "outputDir": str(adapter_dir),
            "trainRuntimeSeconds": round(time.time() - started, 1),
            "trainLoss": train_metrics.get("train_loss"),
        })
        write_status(job_dir, state)
        log(f"Training complete in {state['trainRuntimeSeconds']}s. Adapter: {adapter_dir}")
        return 0
    except Exception as exc:  # noqa: BLE001 - the real message goes to status.json and the log
        message = str(exc).strip() or exc.__class__.__name__
        if len(message) > 600:
            message = message[:597] + "..."
        state.update({"state": "failed", "message": message})
        write_status(job_dir, state)
        log(f"Training failed: {message}")
        traceback.print_exc()
        return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Refine AI 6 LoRA / QLoRA adapter trainer")
    parser.add_argument("--job-dir", required=True, help="Folder holding config.json, train.jsonl and val.jsonl")
    parser.add_argument("--dry-run", action="store_true", help="Validate the job files with the standard library only")
    args = parser.parse_args()
    job_dir = Path(args.job_dir).resolve()
    if not job_dir.is_dir():
        print(f"Job folder does not exist: {job_dir}", file=sys.stderr)
        return 1
    if args.dry_run:
        return dry_run(job_dir)
    try:
        config, train_rows, val_rows = prepare(job_dir)
    except Exception as exc:  # noqa: BLE001 - write a real failure status
        write_status(job_dir, {"state": "failed", "message": str(exc)[:600], "step": 0, "totalSteps": 0, "percent": 0})
        print(f"Training job is not valid: {exc}", file=sys.stderr)
        return 1
    return train(job_dir, config, train_rows, val_rows)


if __name__ == "__main__":
    sys.exit(main())
