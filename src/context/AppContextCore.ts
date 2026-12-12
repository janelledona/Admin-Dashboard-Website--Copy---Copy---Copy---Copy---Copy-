import { createContext } from "react";
import type { AppState } from "@/context/AppContext";

export const AppContext = createContext<AppState | null>(null);
