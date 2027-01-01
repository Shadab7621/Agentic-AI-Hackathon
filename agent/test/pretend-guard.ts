import { readFileSync } from "node:fs";
import type { Data } from "../src/tools.ts";

const read = (name: string): Data =>
  JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as Data;

export const FORECAST = read("./forecast.json");
export const MONTH = read("./month.json");

/** Answers like the real guard does for Riya's demo week. */
export async function pretendGuard(name: string, input: Data): Promise<Data> {
  if (name === "get_forecast") return FORECAST;
  if (name === "get_month") return MONTH;
  const skip = Array.isArray(input.skip) ? [...input.skip].sort().join("+") : "";
  const plans: Record<string, Data> = {
    gym: { id: "a1", title: "Pause Gym once", skip: ["gym"], left_paise: 5200, status: "pending" },
    "gym+netflix": {
      id: "a1",
      title: "Pause Gym and Netflix once",
      skip: ["gym", "netflix"],
      left_paise: 70100,
      status: "pending",
    },
  };
  if (skip.includes("rent") || skip.includes("emi") || skip.includes("phone")) {
    return { status: "refused", rule: "Protected payments", message: "This payment is protected." };
  }
  return (
    plans[skip] ?? {
      status: "refused",
      rule: "The plan must work",
      message: "This plan would not stop a payment from failing.",
    }
  );
}
