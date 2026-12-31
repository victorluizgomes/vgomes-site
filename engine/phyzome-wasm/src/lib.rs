//! A C-style doorway to PHYZOME for a web worker: score JSON in, samples out.
//! No wasm-bindgen, so building needs only `cargo`. One render at a time.
use phyzome::player::Player;
use std::cell::RefCell;

/// PHYZOME mixes to whole signed 24-bit words.
const FULL_SCALE: f64 = 8_388_608.;

thread_local! {
    /// Left channel, then right channel, as f32 in -1..1 at 48 kHz.
    static SAMPLES: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
    static ERROR: RefCell<String> = const { RefCell::new(String::new()) };
}

/// Room for `len` bytes of score JSON. `render` takes it back.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}

/// Renders the score at `ptr` and frees it. Returns the number of frames
/// (a 4 s tail included), or -1 with a sentence in `error_ptr`/`error_len`.
///
/// # Safety
/// `ptr` and `len` must come from one `alloc` call and not be used again.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn render(ptr: *mut u8, len: usize) -> i32 {
    let score = unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) };
    SAMPLES.with_borrow_mut(|s| *s = Vec::new());
    match Player::open(&score).and_then(|mut p| p.mix()) {
        Ok(mix) => {
            let left = mix.iter().map(|f| (f[0] / FULL_SCALE) as f32);
            let right = mix.iter().map(|f| (f[1] / FULL_SCALE) as f32);
            SAMPLES.with_borrow_mut(|s| *s = left.chain(right).collect());
            mix.len() as i32
        }
        Err(e) => {
            ERROR.with_borrow_mut(|slot| *slot = e);
            -1
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn samples_ptr() -> *const f32 {
    SAMPLES.with_borrow(|s| s.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn error_ptr() -> *const u8 {
    ERROR.with_borrow(|s| s.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn error_len() -> usize {
    ERROR.with_borrow(|s| s.len())
}
