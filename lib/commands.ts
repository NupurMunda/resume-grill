/** Spoken commands. Only a whole utterance counts, so "I don't know the exact figure, but…" is an answer. */

export type Command = "repeat" | "skip" | "idk";

const FILLER = "(?:(?:um+|uh+|er+|hmm+|okay|ok|so|well|actually|sorry|please|hey)\\s+)*";

const PHRASES: Record<Command, string> = {
  repeat:
    "(?:(?:can|could|would) you (?:please )?)?(?:repeat(?: that| it| the question)?|say (?:that|it) again|(?:ask|read) (?:that|it|the question) again)|come again|pardon(?: me)?|repeat",
  skip: "(?:(?:can we|let's|lets|i want to|i'd like to) )?(?:skip|pass)(?: (?:this|that|it|this one|that one|this question|the question))?|next(?: question)?",
  idk: "(?:i(?:'m| am) )?(?:not sure)|i (?:really )?(?:don't|do not|dont) know(?: (?:this|that|this one|that one|the answer))?|(?:i have )?no idea",
};

export function detectCommand(transcript: string): Command | null {
  const said = transcript
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [command, phrase] of Object.entries(PHRASES)) {
    if (new RegExp(`^${FILLER}(?:${phrase})(?: (?:please|sorry|thanks|thank you))?$`).test(said)) return command as Command;
  }
  return null;
}
