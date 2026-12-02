import { describe, expect, it } from "vitest";
import { numbersIn, validateExplanation } from "../src/ai/validate";

const input = {
  title: "Tuesdays 2pm to 5pm have 3 people on for sales that need 1.",
  weekly_amount: "$107",
  facts: { average_sales_per_hour: "$48", people_on_clock: 3, people_needed: 1, increase: "12%" },
};

describe("AI explanation guard", () => {
  it("reads numbers the way a person would write them", () => {
    expect(numbersIn("about $1,240.50 a week, up 12% since 2pm")).toEqual(["1240.5", "12%", "2"]);
  });
  it("accepts an explanation that only restates numbers from the finding", () => {
    expect(validateExplanation("On Tuesdays from 2pm to 5pm you have 3 people on, but $48 an hour of sales needs 1. That costs about $107 a week.", input)).toEqual({ ok: true });
  });
  it("rejects any number the code did not compute", () => {
    expect(validateExplanation("This costs about $5,564 a year.", input)).toEqual({ ok: false, reason: "number not in the finding: 5564" });
    expect(validateExplanation("That is $107.50 a week.", input)).toMatchObject({ ok: false });
    expect(validateExplanation("Sales are up 15%.", input)).toMatchObject({ ok: false });
  });
  it("rejects spelled-out numbers, which would dodge the check", () => {
    expect(validateExplanation("You could save about two hundred dollars.", input)).toMatchObject({ ok: false });
  });
  it("rejects em dashes, exclamation marks, banned words and long answers", () => {
    expect(validateExplanation("You have 3 people on — too many.", input)).toMatchObject({ ok: false });
    expect(validateExplanation("You have 3 people on!", input)).toMatchObject({ ok: false });
    expect(validateExplanation("Leverage your 3 people.", input)).toMatchObject({ ok: false });
    expect(validateExplanation("A. B. C. D.", input)).toMatchObject({ ok: false, reason: "more than 3 sentences" });
  });
});
