import "@wibble-guru/boilerplate/base.css";
import { render } from "preact";
import { App } from "./App";
import "./styles.css";
import "./fonts.css";

render(<App />, document.getElementById("root")!);
