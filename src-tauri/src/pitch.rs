use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct PitchEvent {
    pub frequency: Option<f32>,
    pub midi: Option<f32>,
    pub note: Option<String>,
    pub cents: Option<f32>,
    pub confidence: f32,
    pub rms: f32,
    pub sample_rate: u32,
}

pub struct PitchResult {
    pub frequency: Option<f32>,
    pub confidence: f32,
    pub rms: f32,
}

pub fn build_event(
    frequency: Option<f32>,
    confidence: f32,
    rms: f32,
    sample_rate: u32,
    a4: f32,
) -> PitchEvent {
    match frequency {
        Some(freq) => {
            let midi = midi_from_frequency(freq, a4);
            let nearest = midi.round();
            let cents = (midi - nearest) * 100.0;
            PitchEvent {
                frequency: Some(freq),
                midi: Some(midi),
                note: Some(note_name(nearest as i32)),
                cents: Some(cents),
                confidence,
                rms,
                sample_rate,
            }
        }
        None => PitchEvent {
            frequency: None,
            midi: None,
            note: None,
            cents: None,
            confidence,
            rms,
            sample_rate,
        },
    }
}

fn midi_from_frequency(frequency: f32, a4: f32) -> f32 {
    69.0 + 12.0 * (frequency / a4).log2()
}

fn note_name(midi: i32) -> String {
    const NAMES: [&str; 12] = [
        "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
    ];
    let octave = midi.div_euclid(12) - 1;
    let name = NAMES[midi.rem_euclid(12) as usize];
    format!("{name}{octave}")
}

pub fn detect_pitch(samples: &[f32], sample_rate: u32) -> PitchResult {
    let rms = (samples.iter().map(|sample| sample * sample).sum::<f32>()
        / samples.len().max(1) as f32)
        .sqrt();

    if samples.len() < 64 || rms < 0.003 {
        return PitchResult {
            frequency: None,
            confidence: 0.0,
            rms,
        };
    }

    let max_tau = ((sample_rate as f32 / 60.0) as usize).min(samples.len() / 2);
    let min_tau = ((sample_rate as f32 / 1200.0) as usize).max(2);
    if max_tau <= min_tau + 2 {
        return PitchResult {
            frequency: None,
            confidence: 0.0,
            rms,
        };
    }

    let mut difference = vec![0.0f32; max_tau + 1];
    for tau in 1..=max_tau {
        let mut sum = 0.0f32;
        let limit = samples.len() - tau;
        for index in 0..limit {
            let delta = samples[index] - samples[index + tau];
            sum += delta * delta;
        }
        difference[tau] = sum;
    }

    let mut cmndf = vec![1.0f32; max_tau + 1];
    let mut running_sum = 0.0f32;
    for tau in 1..=max_tau {
        running_sum += difference[tau];
        cmndf[tau] = if running_sum > 0.0 {
            difference[tau] * tau as f32 / running_sum
        } else {
            1.0
        };
    }

    let threshold = 0.15;
    let mut tau_candidate = None;
    for tau in min_tau..max_tau {
        if cmndf[tau] < threshold {
            let mut best = tau;
            while best + 1 < max_tau && cmndf[best + 1] < cmndf[best] {
                best += 1;
            }
            tau_candidate = Some(best);
            break;
        }
    }

    let tau = match tau_candidate {
        Some(tau) => tau,
        None => {
            let mut best = min_tau;
            for tau in min_tau..=max_tau {
                if cmndf[tau] < cmndf[best] {
                    best = tau;
                }
            }
            if cmndf[best] > 0.35 {
                return PitchResult {
                    frequency: None,
                    confidence: (1.0 - cmndf[best]).clamp(0.0, 1.0),
                    rms,
                };
            }
            best
        }
    };

    let mut refined_tau = tau as f32;
    if tau > min_tau && tau < max_tau {
        let s0 = cmndf[tau - 1];
        let s1 = cmndf[tau];
        let s2 = cmndf[tau + 1];
        let denominator = 2.0 * (s0 - 2.0 * s1 + s2);
        if denominator.abs() > 1e-9 {
            let shift = ((s0 - s2) / denominator).clamp(-0.5, 0.5);
            refined_tau += shift;
        }
    }

    let frequency = sample_rate as f32 / refined_tau;
    if !(50.0..=1500.0).contains(&frequency) {
        return PitchResult {
            frequency: None,
            confidence: 0.0,
            rms,
        };
    }

    PitchResult {
        frequency: Some(frequency),
        confidence: (1.0 - cmndf[tau]).clamp(0.0, 1.0),
        rms,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(frequency: f32, sample_rate: u32, length: usize) -> Vec<f32> {
        let phase_step = 2.0 * std::f32::consts::PI * frequency / sample_rate as f32;
        (0..length)
            .map(|index| 0.5 * (phase_step * index as f32).sin())
            .collect()
    }

    #[test]
    fn detects_common_notes() {
        for (frequency, expected_note) in
            [(82.41, "E2"), (261.63, "C4"), (440.0, "A4"), (1046.5, "C6")]
        {
            let samples = sine(frequency, 48_000, 2048);
            let result = detect_pitch(&samples, 48_000);
            let detected = result.frequency.expect("voiced signal");
            assert!(
                (detected - frequency).abs() < 1.0,
                "expected {frequency} Hz, got {detected} Hz"
            );
            let event = build_event(Some(detected), result.confidence, result.rms, 48_000, 440.0);
            assert_eq!(event.note.as_deref(), Some(expected_note));
        }
    }

    #[test]
    fn detects_notes_at_8k_and_96k() {
        for (frequency, sample_rate, window, expected_note) in [
            (82.41, 8_000, 1024, "E2"),
            (440.0, 8_000, 1024, "A4"),
            (261.63, 96_000, 2048, "C4"),
            (440.0, 96_000, 2048, "A4"),
        ] {
            let samples = sine(frequency, sample_rate, window);
            let result = detect_pitch(&samples, sample_rate);
            let detected = result.frequency.expect("voiced signal");
            assert!(
                (detected - frequency).abs() < 1.0,
                "expected {frequency} Hz at {sample_rate} Hz, got {detected} Hz"
            );
            let event = build_event(
                Some(detected),
                result.confidence,
                result.rms,
                sample_rate,
                440.0,
            );
            assert_eq!(event.note.as_deref(), Some(expected_note));
        }
    }

    #[test]
    fn silence_is_unvoiced() {
        let samples = vec![0.0f32; 2048];
        assert!(detect_pitch(&samples, 48_000).frequency.is_none());
    }

    #[test]
    fn note_names_are_correct() {
        assert_eq!(note_name(69), "A4");
        assert_eq!(note_name(60), "C4");
        assert_eq!(note_name(21), "A0");
        assert_eq!(note_name(84), "C6");
    }

    #[test]
    fn cents_are_relative_to_nearest_note() {
        let event = build_event(Some(452.0), 1.0, 0.5, 48_000, 440.0);
        assert_eq!(event.note.as_deref(), Some("A4"));
        assert!((event.cents.unwrap() - 46.58).abs() < 0.2);
    }

    #[test]
    fn a4_calibration_changes_the_reference() {
        let event = build_event(Some(442.0), 1.0, 0.5, 48_000, 442.0);
        assert_eq!(event.note.as_deref(), Some("A4"));
        assert!(event.cents.unwrap().abs() < 0.1);
    }
}
