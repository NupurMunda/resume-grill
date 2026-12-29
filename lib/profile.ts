import { z } from "zod";

// No length limits here: strict JSON schema modes don't enforce them.
export const profileSchema = z.object({
  skills: z.array(z.object({ name: z.string(), evidence: z.string() })),
  projects: z.array(
    z.object({ name: z.string(), summary: z.string(), tech: z.array(z.string()), claims: z.array(z.string()) }),
  ),
  experience: z.array(z.object({ role: z.string(), duration: z.string(), highlights: z.array(z.string()) })),
});

export type Profile = z.infer<typeof profileSchema>;

const squash = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, "");
const numbers = (value: string) => value.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];

/** Drops skills and measured claims that the resume text doesn't support. */
export function groundProfile(profile: Profile, resumeText: string): Profile {
  const haystack = squash(resumeText);
  const known = new Set(numbers(resumeText));
  return {
    ...profile,
    skills: profile.skills.filter((skill) => squash(skill.name) !== "" && haystack.includes(squash(skill.name))),
    projects: profile.projects.map((project) => ({
      ...project,
      claims: project.claims.filter((claim) => numbers(claim).every((n) => known.has(n))),
    })),
  };
}

export const isEmptyProfile = (p: Profile) => p.skills.length + p.projects.length + p.experience.length === 0;
