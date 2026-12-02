/** Client-safe (no Prisma): the line Reading shows to a learner who can't study yet. */
export function studyGapMessage(added: string, waiting: number): string {
  const words = `${waiting} word${waiting === 1 ? "" : "s"}`;
  return `${added} · ${words} waiting — subscribe to study them with spaced repetition`;
}
