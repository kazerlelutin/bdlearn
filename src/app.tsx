import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Suspense, type ParentProps } from "solid-js";
import { ReadingSession } from "./features/reader/session";
import "./ui/styles.css";

function Root(props: ParentProps) {
  return <ReadingSession><Suspense>{props.children}</Suspense></ReadingSession>;
}

export default function App() {
  return <Router root={Root}><FileRoutes /></Router>;
}
