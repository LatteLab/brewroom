"use client";
import { useState } from "react";
import type { CourseContent } from "../../lib/course-content";
import { WeeklySchedule } from "../../components/weekly-schedule";
import { saveCourse } from "./actions";
import { Field, ScheduleEditor } from "./schedule-editor";

const copyFields = {
  overview: "Overview",
  participation: "Participation",
  meets: "Meeting time",
  room: "Room",
  credit: "Credit",
  prerequisites: "Prerequisites",
  officeHours: "Office hours",
  grading: "Grading policy",
  ai: "AI policy (one bullet per line)",
  logistics: "Logistics and accessibility",
  projectBrief: "Project brief for signed-in students",
  syllabus: "Syllabus PDF link",
} as const;

export function CourseEditor({
  initial,
  initialRevision,
}: {
  initial: CourseContent;
  initialRevision: number;
}) {
  const [content, setContent] = useState(initial);
  const [revision, setRevision] = useState(initialRevision);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  function update(change: (draft: CourseContent) => void) {
    setContent((current) => {
      const next = structuredClone(current);
      change(next);
      return next;
    });
    setMessage("Unsaved changes");
  }
  async function save(mode: "draft" | "publish") {
    setSaving(true);
    try {
      const result = await saveCourse(content, revision, mode);
      if (result.revision !== undefined) {
        setRevision(result.revision);
        setMessage(
          mode === "publish"
            ? "Published to the course site."
            : "Draft saved. Only instructors can see your edits.",
        );
      } else setMessage(result.error ?? "Unable to save.");
    } catch {
      setMessage(
        "Could not confirm the save. Check your connection and sign-in, then reload before retrying.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <fieldset disabled={saving} className="editor-shell">
      <p>
        Save a private draft as you work. Publish when students should see the
        changes.
      </p>
      <div className="desk-row">
        <button onClick={() => setPreview(!preview)} className="secondary">
          {preview ? "Back to editing" : "Preview changes"}
        </button>
        <button onClick={() => save("draft")} className="secondary">
          Save draft
        </button>
        <button onClick={() => save("publish")}>Publish changes</button>
      </div>
      <p role="status" aria-live="polite">
        {message}
      </p>
      {preview ? (
        <>
          <h2>Course information</h2>
          {(Object.keys(copyFields) as (keyof typeof copyFields)[]).map(
            (key) => (
              <p key={key}>
                <strong>{copyFields[key]}</strong>
                <br />
                {content[key]}
              </p>
            ),
          )}
          <h3>Teaching team</h3>
          {content.instructors.map((person, i) => (
            <p key={i}>
              {person.name} · {person.email}
            </p>
          ))}
          {content.announcements.map((a, i) => (
            <article key={i}>
              <h3>{a.title}</h3>
              <time>{a.date}</time>
              <p>{a.body}</p>
            </article>
          ))}
          <h2>Class schedule</h2>
          <WeeklySchedule weeks={content.weeks} />
        </>
      ) : (
        <>
          <h2>Class schedule</h2>
          <ScheduleEditor
            weeks={content.weeks}
            update={(change) => update((draft) => change(draft.weeks))}
          />
          <details>
            <summary>Course information and project brief</summary>
            <div className="desk-fields">
              {(Object.keys(copyFields) as (keyof typeof copyFields)[]).map(
                (key) => (
                  <Field
                    key={key}
                    label={copyFields[key]}
                    value={content[key]}
                    long={[
                      "overview",
                      "participation",
                      "grading",
                      "ai",
                      "logistics",
                      "projectBrief",
                    ].includes(key)}
                    onChange={(value) =>
                      update((draft) => {
                        draft[key] = value;
                      })
                    }
                  />
                ),
              )}
            </div>
          </details>
          <details>
            <summary>Teaching team contacts</summary>
            <p>
              These names and addresses appear on the homepage. Instructor
              sign-in access is managed separately.
            </p>
            {content.instructors.map((person, i) => (
              <div key={i} className="desk-row">
                <Field
                  label="Instructor name"
                  value={person.name}
                  onChange={(value) =>
                    update((d) => {
                      d.instructors[i].name = value;
                    })
                  }
                />
                <Field
                  label="Public email"
                  value={person.email}
                  onChange={(value) =>
                    update((d) => {
                      d.instructors[i].email = value;
                    })
                  }
                />
                <Field
                  label="Personal website (optional)"
                  value={person.website ?? ""}
                  onChange={(value) =>
                    update((d) => {
                      d.instructors[i].website = value.trim() || undefined;
                    })
                  }
                />
              </div>
            ))}
          </details>
          <details>
            <summary>Announcements ({content.announcements.length})</summary>
            {content.announcements.map((a, i) => (
              <div className="desk-fields" key={i}>
                <label>
                  Date
                  <input
                    type="date"
                    value={a.date}
                    onChange={(e) => {
                      const value = e.target.value;
                      update((d) => {
                        d.announcements[i].date = value;
                      });
                    }}
                  />
                </label>
                <Field
                  label="Announcement title"
                  value={a.title}
                  onChange={(value) =>
                    update((d) => {
                      d.announcements[i].title = value;
                    })
                  }
                />
                <Field
                  label="Announcement text"
                  long
                  value={a.body}
                  onChange={(value) =>
                    update((d) => {
                      d.announcements[i].body = value;
                    })
                  }
                />
                <button
                  className="secondary"
                  onClick={() =>
                    update((d) => {
                      d.announcements.splice(i, 1);
                    })
                  }
                >
                  Remove announcement
                </button>
              </div>
            ))}
            <button
              className="secondary"
              onClick={() =>
                update((d) => {
                  d.announcements.unshift({
                    title: "",
                    body: "",
                    date: new Date().toISOString().slice(0, 10),
                  });
                })
              }
            >
              Add announcement
            </button>
          </details>
        </>
      )}
    </fieldset>
  );
}
