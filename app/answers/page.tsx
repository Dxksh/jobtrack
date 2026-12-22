import type { Metadata } from "next";
import { AddAnswers, AnswerList } from "@/components/answers";
import * as db from "@/lib/db";

export const metadata: Metadata = { title: "Saved answers" };

export default function Answers() {
  return (
    <>
      <div className="head"><h1>Saved answers</h1><AddAnswers /></div>
      <AnswerList answers={db.answers()} companies={db.jobs().map((j) => j.company)} manage />
    </>
  );
}
