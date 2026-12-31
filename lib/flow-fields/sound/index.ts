/** The music of the Flow Fields page. Nothing is downloaded or opened until the first play(). */
import type { FlowSound } from "../types";
import { Player } from "./player";

export const createFlowSound = (): FlowSound => new Player();
