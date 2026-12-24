import { describe, expect, it } from "vitest";
import { answeredFollowUps, remainingFollowUps } from "./GrantStudio";

describe("Studio follow-ups", () => {
  it("submits only answered questions and retains unanswered and newly raised questions", () => {
    const submitted = answeredFollowUps(["First?", "Second?", "Third?"], { "First?": "  Answer  ", "Second?": "  " });
    expect(submitted).toEqual([{ question: "First?", answer: "Answer" }]);
    expect(remainingFollowUps(["First?", "Second?", "Third?"], submitted, ["Third?", "New?"])).toEqual(["Second?", "Third?", "New?"]);
  });

  it("keeps a question the model asks again and limits each request to twelve answers", () => {
    const questions = Array.from({ length: 13 }, (_, index) => `Question ${index}`);
    const answers = Object.fromEntries(questions.map((question) => [question, "Answer"]));
    const submitted = answeredFollowUps(questions, answers);
    expect(submitted).toHaveLength(12);
    expect(remainingFollowUps(questions, submitted, [questions[0]])).toEqual([questions[12], questions[0]]);
  });
});
