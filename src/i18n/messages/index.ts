import type { Locale } from "../config";
import { pt, type Messages } from "./pt";
import { en } from "./en";

export type { Messages };
export const MESSAGES: Record<Locale, Messages> = { pt, en };
