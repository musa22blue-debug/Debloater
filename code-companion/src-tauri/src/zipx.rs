// Minimal, strict ZIP reader for update packages.
//
// Supports the two methods update packages use: stored (0) and deflate (8). It reads
// sizes from the central directory (so data descriptors are fine) and verifies CRC-32.
// Anything unusual is rejected rather than guessed at.
use crate::error::{ApiError, ApiResult};
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};

const EOCD_SIG: u32 = 0x0605_4b50;
const CENTRAL_SIG: u32 = 0x0201_4b50;
const LOCAL_SIG: u32 = 0x0403_4b50;
const MAX_ENTRIES: usize = 10_000;
const MAX_TOTAL_UNCOMPRESSED: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct ZipEntry {
    pub name: String,
    pub data: Vec<u8>,
    pub is_dir: bool,
}

fn bad(message: &str) -> ApiError {
    ApiError::new("BAD_FEED", format!("The update package is not valid: {message}"))
}

fn u16_at(data: &[u8], at: usize) -> Option<u16> {
    data.get(at..at + 2).map(|b| u16::from_le_bytes([b[0], b[1]]))
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    data.get(at..at + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
}

/// Normalise a zip entry name into a relative path without any way to escape the target folder.
pub fn safe_entry_path(name: &str) -> ApiResult<PathBuf> {
    let normalised = name.replace('\\', "/");
    if normalised.starts_with('/') || normalised.contains('\0') {
        return Err(bad("the package contains an unsafe file path"));
    }
    // Windows drive letters such as "C:" or UNC style prefixes.
    if normalised.len() >= 2 && normalised.as_bytes()[1] == b':' {
        return Err(bad("the package contains an unsafe file path"));
    }
    let mut out = PathBuf::new();
    for part in normalised.split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            return Err(bad("the package contains an unsafe file path"));
        }
        if part.contains(':') || part.chars().any(|c| c.is_control()) {
            return Err(bad("the package contains an unsafe file path"));
        }
        out.push(part);
    }
    if out.as_os_str().is_empty() {
        return Err(bad("the package contains an empty file path"));
    }
    // Belt and braces: only plain file-name components may remain.
    if out.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err(bad("the package contains an unsafe file path"));
    }
    Ok(out)
}

struct CentralEntry {
    name: String,
    method: u16,
    crc: u32,
    compressed_size: u64,
    uncompressed_size: u64,
    local_offset: u64,
}

fn read_central(data: &[u8]) -> ApiResult<Vec<CentralEntry>> {
    if data.len() < 22 {
        return Err(bad("the file is too small to be a zip archive"));
    }
    // Find the End Of Central Directory record scanning back over a possible comment (max 65535).
    let min = data.len().saturating_sub(22 + 65_535);
    let mut eocd = None;
    let mut i = data.len() - 22;
    loop {
        if u32_at(data, i) == Some(EOCD_SIG) {
            eocd = Some(i);
            break;
        }
        if i == min {
            break;
        }
        i -= 1;
    }
    let eocd = eocd.ok_or_else(|| bad("the end of the zip archive is missing"))?;
    let total = u16_at(data, eocd + 10).ok_or_else(|| bad("the zip directory is cut short"))? as usize;
    let cd_size = u32_at(data, eocd + 12).ok_or_else(|| bad("the zip directory is cut short"))? as usize;
    let cd_offset = u32_at(data, eocd + 16).ok_or_else(|| bad("the zip directory is cut short"))? as usize;
    if total == 0xFFFF || cd_size == 0xFFFF_FFFF || cd_offset == 0xFFFF_FFFF {
        return Err(bad("ZIP64 archives are not supported for updates"));
    }
    if total > MAX_ENTRIES {
        return Err(bad("the archive has too many files"));
    }
    let end = cd_offset.checked_add(cd_size).ok_or_else(|| bad("the zip directory is damaged"))?;
    if end > data.len() {
        return Err(bad("the zip directory is outside the file"));
    }
    let mut pos = cd_offset;
    let mut entries = Vec::with_capacity(total);
    for _ in 0..total {
        if u32_at(data, pos) != Some(CENTRAL_SIG) {
            return Err(bad("a zip directory record is damaged"));
        }
        let method = u16_at(data, pos + 10).ok_or_else(|| bad("zip record cut short"))?;
        let crc = u32_at(data, pos + 16).ok_or_else(|| bad("zip record cut short"))?;
        let compressed_size = u32_at(data, pos + 20).ok_or_else(|| bad("zip record cut short"))? as u64;
        let uncompressed_size = u32_at(data, pos + 24).ok_or_else(|| bad("zip record cut short"))? as u64;
        let name_len = u16_at(data, pos + 28).ok_or_else(|| bad("zip record cut short"))? as usize;
        let extra_len = u16_at(data, pos + 30).ok_or_else(|| bad("zip record cut short"))? as usize;
        let comment_len = u16_at(data, pos + 32).ok_or_else(|| bad("zip record cut short"))? as usize;
        let local_offset = u32_at(data, pos + 42).ok_or_else(|| bad("zip record cut short"))? as u64;
        let name_start = pos + 46;
        let name_end = name_start.checked_add(name_len).ok_or_else(|| bad("zip record damaged"))?;
        let name_bytes = data.get(name_start..name_end).ok_or_else(|| bad("zip record cut short"))?;
        let name = String::from_utf8_lossy(name_bytes).to_string();
        entries.push(CentralEntry { name, method, crc, compressed_size, uncompressed_size, local_offset });
        pos = name_end
            .checked_add(extra_len)
            .and_then(|p| p.checked_add(comment_len))
            .ok_or_else(|| bad("zip record damaged"))?;
        if pos > end {
            return Err(bad("zip directory records overrun the directory"));
        }
    }
    Ok(entries)
}

fn read_entry(data: &[u8], entry: &CentralEntry) -> ApiResult<Vec<u8>> {
    let offset = entry.local_offset as usize;
    if u32_at(data, offset) != Some(LOCAL_SIG) {
        return Err(bad("a file header is damaged"));
    }
    let name_len = u16_at(data, offset + 26).ok_or_else(|| bad("file header cut short"))? as usize;
    let extra_len = u16_at(data, offset + 28).ok_or_else(|| bad("file header cut short"))? as usize;
    let start = offset
        .checked_add(30)
        .and_then(|p| p.checked_add(name_len))
        .and_then(|p| p.checked_add(extra_len))
        .ok_or_else(|| bad("file header damaged"))?;
    let compressed_len = usize::try_from(entry.compressed_size).map_err(|_| bad("file is too large"))?;
    let end = start.checked_add(compressed_len).ok_or_else(|| bad("file is cut short"))?;
    let raw = data.get(start..end).ok_or_else(|| bad("the archive is cut short"))?;
    let size = usize::try_from(entry.uncompressed_size).map_err(|_| bad("file is too large"))?;
    let out = match entry.method {
        0 => raw.to_vec(),
        8 => {
            // Never inflate past the size the directory promised (plus one byte, so a
            // lying header is caught by the size check below instead of eating memory).
            let mut decoder = flate2::read::DeflateDecoder::new(Cursor::new(raw));
            let mut buf = Vec::with_capacity(size.min(1024 * 1024));
            let limit = entry.uncompressed_size.saturating_add(1);
            (&mut decoder)
                .take(limit)
                .read_to_end(&mut buf)
                .map_err(|_| bad("a compressed file is damaged"))?;
            buf
        }
        _ => return Err(bad("a file uses an unsupported compression method")),
    };
    if out.len() as u64 != entry.uncompressed_size {
        return Err(bad("a file has the wrong size"));
    }
    let mut hasher = crc32fast::Hasher::new();
    hasher.update(&out);
    if hasher.finalize() != entry.crc {
        return Err(bad("a file failed its checksum"));
    }
    Ok(out)
}

/// Read every file in a zip archive held in memory.
pub fn read_zip(data: &[u8]) -> ApiResult<Vec<ZipEntry>> {
    let central = read_central(data)?;
    let mut total: u64 = 0;
    let mut entries = Vec::with_capacity(central.len());
    for item in &central {
        let is_dir = item.name.ends_with('/') || item.name.ends_with('\\');
        // Validate every name (including directories) before doing any work.
        safe_entry_path(&item.name)?;
        total = total.saturating_add(item.uncompressed_size);
        if total > MAX_TOTAL_UNCOMPRESSED {
            return Err(bad("the archive expands to an unreasonable size"));
        }
        if is_dir {
            entries.push(ZipEntry { name: item.name.clone(), data: Vec::new(), is_dir: true });
            continue;
        }
        let bytes = read_entry(data, item)?;
        entries.push(ZipEntry { name: item.name.clone(), data: bytes, is_dir: false });
    }
    Ok(entries)
}

/// Extract a zip archive under `dest`, returning the relative paths that were written.
pub fn extract_zip(data: &[u8], dest: &Path) -> ApiResult<Vec<String>> {
    let entries = read_zip(data)?;
    std::fs::create_dir_all(dest)?;
    let mut written = Vec::new();
    for entry in entries {
        let rel = safe_entry_path(&entry.name)?;
        let target = dest.join(&rel);
        if entry.is_dir {
            std::fs::create_dir_all(&target)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&target, &entry.data)?;
        written.push(rel.to_string_lossy().replace('\\', "/"));
    }
    Ok(written)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// Build a tiny stored-method zip in memory for tests.
    pub fn make_zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut out = Vec::new();
        let mut central = Vec::new();
        for (name, data) in files {
            let offset = out.len() as u32;
            let mut hasher = crc32fast::Hasher::new();
            hasher.update(data);
            let crc = hasher.finalize();
            out.write_all(&0x0403_4b50u32.to_le_bytes()).unwrap();
            out.write_all(&[20, 0, 0, 0, 0, 0, 0, 0, 0, 0]).unwrap();
            out.write_all(&crc.to_le_bytes()).unwrap();
            out.write_all(&(data.len() as u32).to_le_bytes()).unwrap();
            out.write_all(&(data.len() as u32).to_le_bytes()).unwrap();
            out.write_all(&(name.len() as u16).to_le_bytes()).unwrap();
            out.write_all(&0u16.to_le_bytes()).unwrap();
            out.write_all(name.as_bytes()).unwrap();
            out.write_all(data).unwrap();

            central.write_all(&CENTRAL_SIG.to_le_bytes()).unwrap();
            central.write_all(&[20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]).unwrap();
            central.write_all(&crc.to_le_bytes()).unwrap();
            central.write_all(&(data.len() as u32).to_le_bytes()).unwrap();
            central.write_all(&(data.len() as u32).to_le_bytes()).unwrap();
            central.write_all(&(name.len() as u16).to_le_bytes()).unwrap();
            central.write_all(&[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).unwrap();
            central.write_all(&offset.to_le_bytes()).unwrap();
            central.write_all(name.as_bytes()).unwrap();
        }
        let cd_offset = out.len() as u32;
        let cd_size = central.len() as u32;
        out.extend_from_slice(&central);
        out.write_all(&EOCD_SIG.to_le_bytes()).unwrap();
        out.write_all(&[0, 0, 0, 0]).unwrap();
        out.write_all(&(files.len() as u16).to_le_bytes()).unwrap();
        out.write_all(&(files.len() as u16).to_le_bytes()).unwrap();
        out.write_all(&cd_size.to_le_bytes()).unwrap();
        out.write_all(&cd_offset.to_le_bytes()).unwrap();
        out.write_all(&0u16.to_le_bytes()).unwrap();
        out
    }

    #[test]
    fn reads_and_extracts_plain_files() {
        let zip = make_zip(&[("folder/readme.txt", b"hello update"), ("Code Companion.exe", b"MZ fake")]);
        let entries = read_zip(&zip).unwrap();
        assert_eq!(entries.len(), 2);
        let dir = std::env::temp_dir().join(format!("cc-zip-{}", uuid::Uuid::new_v4()));
        let written = extract_zip(&zip, &dir).unwrap();
        assert!(written.contains(&"Code Companion.exe".to_string()));
        assert_eq!(std::fs::read(dir.join("folder/readme.txt")).unwrap(), b"hello update");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_zip_slip_and_absolute_paths() {
        for bad_name in ["../evil.exe", "folder/../../evil.exe", "/abs/evil.exe", "C:\\evil.exe", "a\\..\\..\\evil.exe"] {
            let zip = make_zip(&[(bad_name, b"x")]);
            assert!(read_zip(&zip).is_err(), "{bad_name} must be rejected");
        }
        assert!(safe_entry_path("ok/file.txt").is_ok());
        assert!(safe_entry_path("ok\\file.txt").is_ok());
    }

    #[test]
    fn rejects_corrupt_archives_and_crc_mismatch() {
        assert!(read_zip(b"not a zip at all, definitely not").is_err());
        let mut zip = make_zip(&[("a.txt", b"hello")]);
        let last = zip.len() - 30;
        zip[last] ^= 0xff; // flips a byte in the stored data
        assert!(read_zip(&zip).is_err());
    }

    #[test]
    fn detects_deflate_entries() {
        // Hand-build one deflated entry using flate2's raw deflate encoder.
        let payload = b"Code Companion update payload ".repeat(20);
        let mut encoder = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
        encoder.write_all(&payload).unwrap();
        let compressed = encoder.finish().unwrap();
        let mut hasher = crc32fast::Hasher::new();
        hasher.update(&payload);
        let crc = hasher.finalize();
        let name = "Code Companion.exe";
        let mut out = Vec::new();
        let mut central = Vec::new();
        out.write_all(&LOCAL_SIG.to_le_bytes()).unwrap();
        out.write_all(&[20, 0, 0, 0, 8, 0, 0, 0, 0, 0]).unwrap();
        out.write_all(&crc.to_le_bytes()).unwrap();
        out.write_all(&(compressed.len() as u32).to_le_bytes()).unwrap();
        out.write_all(&(payload.len() as u32).to_le_bytes()).unwrap();
        out.write_all(&(name.len() as u16).to_le_bytes()).unwrap();
        out.write_all(&0u16.to_le_bytes()).unwrap();
        out.write_all(name.as_bytes()).unwrap();
        out.write_all(&compressed).unwrap();
        central.write_all(&CENTRAL_SIG.to_le_bytes()).unwrap();
        central.write_all(&[20, 0, 20, 0, 0, 0, 8, 0, 0, 0, 0, 0]).unwrap();
        central.write_all(&crc.to_le_bytes()).unwrap();
        central.write_all(&(compressed.len() as u32).to_le_bytes()).unwrap();
        central.write_all(&(payload.len() as u32).to_le_bytes()).unwrap();
        central.write_all(&(name.len() as u16).to_le_bytes()).unwrap();
        central.write_all(&[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).unwrap();
        central.write_all(&0u32.to_le_bytes()).unwrap();
        central.write_all(name.as_bytes()).unwrap();
        let cd_offset = out.len() as u32;
        let cd_size = central.len() as u32;
        out.extend_from_slice(&central);
        out.write_all(&EOCD_SIG.to_le_bytes()).unwrap();
        out.write_all(&[0, 0, 0, 0]).unwrap();
        out.write_all(&1u16.to_le_bytes()).unwrap();
        out.write_all(&1u16.to_le_bytes()).unwrap();
        out.write_all(&cd_size.to_le_bytes()).unwrap();
        out.write_all(&cd_offset.to_le_bytes()).unwrap();
        out.write_all(&0u16.to_le_bytes()).unwrap();
        let entries = read_zip(&out).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].data, payload);
    }
}
