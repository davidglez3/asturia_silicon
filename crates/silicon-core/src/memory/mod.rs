//! Byte-addressable little-endian RAM, and its caches.

pub mod cache;

/// Why a memory access was rejected.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum AccessError {
    /// The address is not a multiple of 4.
    Misaligned,
    /// Some of the 4 bytes are outside the memory.
    OutOfRange,
}

/// Random access memory.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ram {
    bytes: Vec<u8>,
}

impl Ram {
    /// Creates a zero-filled memory.
    pub fn new(size: u32) -> Self {
        Self {
            bytes: vec![0; size as usize],
        }
    }

    /// Checks a 32-bit access: alignment first, then range.
    pub fn check(&self, address: u32) -> Result<(), AccessError> {
        if !address.is_multiple_of(4) {
            Err(AccessError::Misaligned)
        } else if u64::from(address) + 4 > self.bytes.len() as u64 {
            Err(AccessError::OutOfRange)
        } else {
            Ok(())
        }
    }

    /// Reads a 32-bit word.
    pub fn read(&self, address: u32) -> Result<u32, AccessError> {
        self.check(address)?;
        let at = address as usize;
        let mut word = [0; 4];
        word.copy_from_slice(&self.bytes[at..at + 4]);
        Ok(u32::from_le_bytes(word))
    }

    /// Writes a 32-bit word.
    pub fn write(&mut self, address: u32, value: u32) -> Result<(), AccessError> {
        self.check(address)?;
        let at = address as usize;
        self.bytes[at..at + 4].copy_from_slice(&value.to_le_bytes());
        Ok(())
    }

    /// The whole contents, for inspection.
    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub(crate) fn clear(&mut self) {
        self.bytes.fill(0);
    }
}
