import type { Metadata } from "next";
import { AddAnswers, AnswerList } from "@/components/answers";
import * as db from "@/lib/db";

export const metadata: Metadata = { title: "Answers" };

export default function Answers() {
  return (
    <>
      <div className="head">
        <div className="title"><h1>Answers</h1><p>Saved to reuse on any application</p></div>
        <AddAnswers />
      </div>
      <AnswerList answers={db.answers()} companies={db.jobs().map((j) => j.company)} manage />
    </>
  );
}
