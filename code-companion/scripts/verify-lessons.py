# Runs the lesson examples and practice solutions produced by verify-lessons.mjs.
import contextlib
import io
import json
import os
import sys
import tempfile
import traceback

if len(sys.argv) < 3:
    print("usage: verify-lessons.py <codeblocks.json> <practices.json>")
    sys.exit(2)

with open(sys.argv[1], encoding="utf-8") as fh:
    blocks = json.load(fh)
with open(sys.argv[2], encoding="utf-8") as fh:
    practices = json.load(fh)

bad_blocks = 0
for item in blocks:
    old = os.getcwd()
    with tempfile.TemporaryDirectory() as td:
        os.chdir(td)
        buf = io.StringIO()
        try:
            with contextlib.redirect_stdout(buf):
                exec(compile(item["source"], "<block>", "exec"), {"__name__": "__main__"})
            out = buf.getvalue().rstrip("\n")
            exp = item["output"].rstrip("\n")
            if out != exp:
                bad_blocks += 1
                print("MISMATCH", item["id"], item["title"])
                print("  expected:", repr(exp[:160]))
                print("  actual:  ", repr(out[:160]))
        except BaseException as error:  # noqa: BLE001 - report any learner-code error
            bad_blocks += 1
            print("ERROR", item["id"], item["title"], type(error).__name__, str(error)[:120])
        finally:
            os.chdir(old)
print(f"code blocks with output: {len(blocks) - bad_blocks}/{len(blocks)} match")

fails = 0
checks_total = 0
checks_pass = 0
for item in practices:
    solution = item["solution"]
    old = os.getcwd()
    with tempfile.TemporaryDirectory() as td:
        os.chdir(td)
        ns = {"__name__": "__main__"}
        buf = io.StringIO()
        err = ""
        try:
            with contextlib.redirect_stdout(buf):
                exec(compile(solution, "<solution>", "exec"), ns)
        except BaseException:  # noqa: BLE001 - report any learner-code error
            err = traceback.format_exc().splitlines()[-1]
        out = buf.getvalue()
        bad = []
        for check in item["checks"]:
            checks_total += 1
            ns["OUT"] = out
            ns["SOURCE"] = solution
            try:
                exec(compile(check.get("test", ""), "<check>", "exec"), ns)
                checks_pass += 1
            except BaseException as error:  # noqa: BLE001 - a failed check is data
                bad.append(f"{check.get('name')}: {str(error)[:120]}")
        os.chdir(old)
        if err or bad:
            fails += 1
            print(item["id"], "SOLUTION ERROR" if err else "", err)
            for message in bad:
                print("   FAIL", message)
print(f"practice solutions: {len(practices) - fails}/{len(practices)} pass; checks: {checks_pass}/{checks_total}")

sys.exit(1 if bad_blocks or fails else 0)
