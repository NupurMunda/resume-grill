"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Profile } from "@/lib/profile";

type Section = keyof Profile;

const lines = (value: string) => value.split("\n");
const clean = (values: string[]) => values.map((v) => v.trim()).filter(Boolean);

/** Gives each item a stable key, so removing one doesn't shuffle the inputs. */
const keyed = <T,>(items: T[]) => items.map((item) => ({ ...item, key: crypto.randomUUID() }));

export default function Review({ id, initial, saved }: { id: string; initial: Profile; saved: boolean }) {
  const router = useRouter();
  const [profile, setProfile] = useState<ReturnType<typeof withKeys>>();
  const [redacted, setRedacted] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | "saved">(saved ? "saved" : "idle");
  const [error, setError] = useState("");

  function withKeys(p: Profile) {
    return { skills: keyed(p.skills), projects: keyed(p.projects), experience: keyed(p.experience) };
  }

  useEffect(() => {
    setProfile(withKeys(initial));
    setRedacted(sessionStorage.getItem(`redacted:${id}`) ?? "");
  }, [id, initial]);

  if (!profile) return <p>Loading…</p>;

  function change<S extends Section>(section: S, index: number, patch: Partial<Profile[S][number]>) {
    setProfile((p) => p && { ...p, [section]: p[section].map((item, i) => (i === index ? { ...item, ...patch } : item)) });
    setStatus("idle");
  }

  function remove(section: Section, index: number) {
    setProfile((p) => p && { ...p, [section]: p[section].filter((_, i) => i !== index) });
    setStatus("idle");
  }

  async function save() {
    if (!profile) return;
    setStatus("busy");
    setError("");
    const body: Profile = {
      skills: profile.skills.filter((s) => s.name.trim()).map(({ name, evidence }) => ({ name, evidence })),
      projects: profile.projects
        .filter((p) => p.name.trim())
        .map(({ name, summary, tech, claims }) => ({ name, summary, tech: clean(tech), claims: clean(claims) })),
      experience: profile.experience
        .filter((e) => e.role.trim())
        .map(({ role, duration, highlights }) => ({ role, duration, highlights: clean(highlights) })),
    };
    try {
      const response = await fetch(`/api/sessions/${id}`, { method: "PUT", body: JSON.stringify(body) });
      if (!response.ok) throw new Error((await response.json()).error);
      setStatus("saved");
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Could not save. Please try again.");
      setStatus("idle");
    }
  }

  async function deleteData() {
    if (!confirm("Delete your data? This can't be undone.")) return;
    const response = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
    if (!response.ok) return setError("Could not delete. Please try again.");
    sessionStorage.removeItem(`redacted:${id}`);
    router.push("/");
  }

  const removeButton = (section: Section, index: number, label: string) => (
    <button type="button" className="danger" onClick={() => remove(section, index)} aria-label={`Remove ${label}`}>
      Remove
    </button>
  );

  return (
    <>
      <h1>Check what we found</h1>
      <p className="muted">Edit or remove anything that is wrong. Questions will be based on this.</p>

      <h2>Skills</h2>
      {profile.skills.length === 0 && <p className="muted">None.</p>}
      {profile.skills.map((skill, i) => (
        <div className="card" key={skill.key}>
          <label>Skill<input type="text" value={skill.name} onChange={(e) => change("skills", i, { name: e.target.value })} /></label>
          <label>Where you used it<input type="text" value={skill.evidence} onChange={(e) => change("skills", i, { evidence: e.target.value })} /></label>
          <div className="actions">{removeButton("skills", i, skill.name)}</div>
        </div>
      ))}

      <h2>Projects</h2>
      {profile.projects.length === 0 && <p className="muted">None.</p>}
      {profile.projects.map((project, i) => (
        <div className="card" key={project.key}>
          <label>Name<input type="text" value={project.name} onChange={(e) => change("projects", i, { name: e.target.value })} /></label>
          <label>Summary<textarea rows={3} value={project.summary} onChange={(e) => change("projects", i, { summary: e.target.value })} /></label>
          <label>Technologies (one per line)<textarea rows={3} value={project.tech.join("\n")} onChange={(e) => change("projects", i, { tech: lines(e.target.value) })} /></label>
          <label>Results you claim (one per line)<textarea rows={2} value={project.claims.join("\n")} onChange={(e) => change("projects", i, { claims: lines(e.target.value) })} /></label>
          <div className="actions">{removeButton("projects", i, project.name)}</div>
        </div>
      ))}

      <h2>Experience</h2>
      {profile.experience.length === 0 && <p className="muted">None.</p>}
      {profile.experience.map((job, i) => (
        <div className="card" key={job.key}>
          <label>Role<input type="text" value={job.role} onChange={(e) => change("experience", i, { role: e.target.value })} /></label>
          <label>Duration<input type="text" value={job.duration} onChange={(e) => change("experience", i, { duration: e.target.value })} /></label>
          <label>Highlights (one per line)<textarea rows={4} value={job.highlights.join("\n")} onChange={(e) => change("experience", i, { highlights: lines(e.target.value) })} /></label>
          <div className="actions">{removeButton("experience", i, job.role)}</div>
        </div>
      ))}

      {redacted && (
        <details className="card">
          <summary>Text that was sent to the AI</summary>
          <pre>{redacted}</pre>
        </details>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {status === "saved" && <p role="status"><strong>Saved.</strong> <Link href={`/s/${id}/interview`}>Go to the interview →</Link></p>}
      <div className="actions">
        <button type="button" onClick={save} disabled={status === "busy"}>{status === "busy" ? "Saving…" : "Looks right"}</button>
        <button type="button" className="danger" onClick={deleteData}>Delete my data</button>
      </div>
    </>
  );
}
