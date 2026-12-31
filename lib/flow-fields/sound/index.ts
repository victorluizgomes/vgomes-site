/** STAND-IN until the sound lands: keeps time, makes no noise. */
import { createFakeSound } from "../fixtures";
import type { FlowSound } from "../types";

export const createFlowSound = (): FlowSound => createFakeSound();
