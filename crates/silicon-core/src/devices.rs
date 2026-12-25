//! Memory-mapped devices (`docs/architecture/HARDWARE.md`): serial console,
//! timer, interrupt controller and screen.

use std::collections::VecDeque;

/// First address of the registers. `[R0 - #256]` when `R0` is 0.
pub const REGISTERS: u32 = 0xFFFF_FF00;
/// First address of the screen. `[R0 - #2048]` when `R0` is 0.
pub const SCREEN: u32 = 0xFFFF_F800;
/// Pixels per side.
pub const SCREEN_SIDE: usize = 16;
const PIXELS: usize = SCREEN_SIDE * SCREEN_SIDE;
/// Cycles needed to send a character: start bit, 8 data bits and stop bit.
pub const CONSOLE_CYCLES: u8 = 10;
/// Characters kept in each direction.
pub const CONSOLE_CAPACITY: usize = 1024;

/// Offsets from [`REGISTERS`].
#[allow(missing_docs)]
pub mod offset {
    pub const CONSOLE_DATA: u32 = 0x00;
    pub const CONSOLE_STATUS: u32 = 0x04;
    pub const TIMER_PERIOD: u32 = 0x10;
    pub const TIMER_COUNT: u32 = 0x14;
    pub const IRQ_ENABLE: u32 = 0x20;
    pub const IRQ_PENDING: u32 = 0x24;
    pub const IRQ_VECTOR: u32 = 0x28;
}
use offset::*;

/// What can request an interrupt.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Source {
    /// The timer reached its period: bit 0.
    Timer = 0,
    /// The console received a character: bit 1.
    Console = 1,
}

/// Something that a device did by itself at the end of a cycle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Tick {
    Requested(Source),
    Sent(u8),
}

/// State of all the devices.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Devices {
    output: VecDeque<u8>,
    sent: u64,
    input: VecDeque<u8>,
    /// Character being sent and cycles left.
    sending: Option<(u8, u8)>,
    period: u32,
    count: u32,
    enable: u32,
    pending: u32,
    vector: u32,
    /// A received character is on the bus in this cycle.
    offered: bool,
    screen: Box<[u32; PIXELS]>,
}

impl Default for Devices {
    fn default() -> Self {
        Self {
            output: VecDeque::new(),
            sent: 0,
            input: VecDeque::new(),
            sending: None,
            period: 0,
            count: 0,
            enable: 0,
            pending: 0,
            vector: 0,
            offered: false,
            screen: Box::new([0; PIXELS]),
        }
    }
}

/// Position of a pixel, if the address belongs to the screen.
fn pixel(address: u32) -> Option<usize> {
    let index = address.wrapping_sub(SCREEN) as usize / 4;
    (index < PIXELS).then_some(index)
}

impl Devices {
    /// Whether a device answers at an aligned address.
    pub fn answers(address: u32) -> bool {
        pixel(address).is_some()
            || matches!(
                address.wrapping_sub(REGISTERS),
                CONSOLE_DATA
                    | CONSOLE_STATUS
                    | TIMER_PERIOD
                    | TIMER_COUNT
                    | IRQ_ENABLE
                    | IRQ_PENDING
                    | IRQ_VECTOR
            )
    }

    /// Value at an address, without consequences.
    pub fn peek(&self, address: u32) -> u32 {
        if let Some(index) = pixel(address) {
            return self.screen[index];
        }
        match address.wrapping_sub(REGISTERS) {
            CONSOLE_DATA => self.input.front().map_or(0, |byte| u32::from(*byte)),
            CONSOLE_STATUS => {
                u32::from(!self.input.is_empty()) | u32::from(self.sending.is_none()) << 1
            }
            TIMER_PERIOD => self.period,
            TIMER_COUNT => self.count,
            IRQ_ENABLE => self.enable,
            IRQ_PENDING => self.pending,
            IRQ_VECTOR => self.vector,
            _ => 0,
        }
    }

    /// Value that a read puts on the bus.
    pub(crate) fn offer(&mut self, address: u32) -> u32 {
        self.offered = address == REGISTERS + CONSOLE_DATA && !self.input.is_empty();
        self.peek(address)
    }

    /// Consequences of a finished read: a character is only received once, and
    /// one that arrived after the bus was driven has not been read.
    pub(crate) fn finish_read(&mut self) {
        if self.offered {
            self.input.pop_front();
        }
    }

    /// `driven` tells which lines carry data.
    pub(crate) fn write(&mut self, address: u32, value: u32, driven: u32) {
        if let Some(index) = pixel(address) {
            self.screen[index] = value;
            return;
        }
        match address.wrapping_sub(REGISTERS) {
            // While one is being sent, others are lost.
            CONSOLE_DATA if self.sending.is_none() && driven & 0xFF != 0 => {
                self.sending = Some((value as u8, CONSOLE_CYCLES));
            }
            TIMER_PERIOD => {
                self.period = value;
                self.count = 0;
            }
            IRQ_ENABLE => self.enable = value & 3,
            // Writing a 1 clears that request.
            IRQ_PENDING => self.pending &= !value,
            IRQ_VECTOR => self.vector = value,
            _ => {}
        }
    }

    /// End of a cycle.
    pub(crate) fn tick(&mut self) -> [Option<Tick>; 2] {
        self.offered = false;
        let mut sent = None;
        if let Some((byte, left)) = &mut self.sending {
            *left -= 1;
            if *left == 0 {
                sent = Some(Tick::Sent(*byte));
                if self.output.len() == CONSOLE_CAPACITY {
                    self.output.pop_front();
                }
                self.output.push_back(*byte);
                self.sent += 1;
                self.sending = None;
            }
        }
        let mut requested = None;
        if self.period > 0 {
            self.count += 1;
            if self.count == self.period {
                self.count = 0;
                requested = self.request(Source::Timer);
            }
        }
        [sent, requested]
    }

    /// Returns the request, unless there already was one.
    fn request(&mut self, source: Source) -> Option<Tick> {
        let bit = 1 << source as u32;
        let is_new = self.pending & bit == 0;
        self.pending |= bit;
        is_new.then_some(Tick::Requested(source))
    }

    /// There is room for another character.
    pub(crate) fn can_receive(&self) -> bool {
        self.input.len() < CONSOLE_CAPACITY
    }

    /// A character arrives from outside. Returns the request that it causes.
    /// It is lost if too many are waiting.
    pub(crate) fn receive(&mut self, byte: u8) -> Option<Tick> {
        if !self.can_receive() {
            return None;
        }
        self.input.push_back(byte);
        self.request(Source::Console)
    }

    /// Address of the handler, if an enabled source is requesting it.
    pub(crate) fn interrupt(&self) -> Option<u32> {
        (self.enable & self.pending != 0).then_some(self.vector)
    }

    /// The last characters sent.
    pub fn output(&self) -> impl Iterator<Item = u8> {
        self.output.iter().copied()
    }

    /// Characters sent since reset.
    pub fn sent(&self) -> u64 {
        self.sent
    }

    /// Characters received and not read yet.
    pub fn waiting(&self) -> usize {
        self.input.len()
    }

    /// Pixels, by rows, as `0xRRGGBB`.
    pub fn screen(&self) -> &[u32; PIXELS] {
        &self.screen
    }

    pub(crate) fn hash(&self, mut word: impl FnMut(u32)) {
        // Never at the end of a cycle.
        if self.offered {
            word(1);
        }
        for queue in [&self.output, &self.input] {
            word(queue.len() as u32);
            queue.iter().for_each(|byte| word((*byte).into()));
        }
        let (byte, left) = self.sending.unwrap_or_default();
        [
            self.sent as u32,
            byte.into(),
            left.into(),
            self.period,
            self.count,
            self.enable,
            self.pending,
            self.vector,
        ]
        .into_iter()
        .chain(*self.screen)
        .for_each(&mut word);
    }
}
