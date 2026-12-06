import { createContext } from "react";

/** Which button of a club website page is showing: "main" for the first button, otherwise the button's id. null outside such a page. */
export const ActivePageContext = createContext<string | null>(null);
