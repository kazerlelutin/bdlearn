import { HttpStatusCode } from "@solidjs/start";
import { NotFound } from "../features/reader/Reader";

export default function Missing() {
  return <><HttpStatusCode code={404} /><NotFound /></>;
}
