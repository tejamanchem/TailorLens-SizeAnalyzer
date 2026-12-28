import type { CaptureEvent, CaptureState } from './types.ts';

export const initialCaptureState: CaptureState = {
  step: 'front_align',
  frontFrame: null,
  sideFrame: null,
  warnings: [],
  errorMessage: null,
};

function mergeWarnings(
  existing: CaptureState['warnings'],
  incoming?: CaptureState['warnings'],
): CaptureState['warnings'] {
  if (!incoming || incoming.length === 0) return existing;
  return Array.from(new Set([...existing, ...incoming]));
}

/**
 * Pure finite state machine governing TailorLens Front -> Side -> Review -> Upload flow.
 */
export function captureReducer(state: CaptureState, event: CaptureEvent): CaptureState {
  switch (event.type) {
    case 'START':
      return { ...initialCaptureState, step: 'front_align' };

    case 'CAPTURE_FRONT':
      if (state.step !== 'front_align') return state;
      return {
        ...state,
        step: state.sideFrame ? 'review' : 'side_align',
        frontFrame: event.frame,
        warnings: mergeWarnings(state.warnings, event.warnings),
        errorMessage: null,
      };

    case 'CAPTURE_SIDE':
      if (state.step !== 'side_align') return state;
      return {
        ...state,
        step: state.frontFrame ? 'review' : 'front_align',
        sideFrame: event.frame,
        warnings: mergeWarnings(state.warnings, event.warnings),
        errorMessage: null,
      };

    case 'RETAKE_FRONT':
      return {
        ...state,
        step: 'front_align',
        frontFrame: null,
        errorMessage: null,
      };

    case 'RETAKE_SIDE':
      return {
        ...state,
        step: 'side_align',
        sideFrame: null,
        errorMessage: null,
      };

    case 'BEGIN_UPLOAD':
      if (!state.frontFrame || !state.sideFrame) {
        return {
          ...state,
          step: 'error',
          errorMessage: 'Both Front and Side photos are required before analysis.',
        };
      }
      return { ...state, step: 'uploading', errorMessage: null };

    case 'UPLOAD_SUCCESS':
      return { ...state, step: 'submitted', errorMessage: null };

    case 'UPLOAD_FAILED':
      return { ...state, step: 'error', errorMessage: event.message };

    case 'RESET':
      return initialCaptureState;

    default:
      return state;
  }
}
