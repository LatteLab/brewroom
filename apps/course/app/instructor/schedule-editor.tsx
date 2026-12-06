import type { CourseContent } from "../../lib/course-content";
import { sessionHalf } from "../../components/weekly-schedule";

type Weeks = CourseContent["weeks"];
type Session = Weeks[number]["meetings"][number]["sessions"][number];
type Mutate<T> = (change: (draft: T) => void) => void;

export function Field({
  label,
  value,
  onChange,
  long = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  long?: boolean;
}) {
  return (
    <label>
      {label}
      {long ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

function SessionFields({
  session,
  half,
  update,
}: {
  session: Session;
  half: 1 | 2;
  update: Mutate<Session>;
}) {
  return (
    <div className="desk-fields">
      <label>
        Slot in the meeting
        <select
          value={half}
          onChange={(event) => {
            const value = Number(event.target.value) === 1 ? 1 : 2;
            update((s) => {
              s.half = value;
            });
          }}
        >
          <option value={1}>Part 1</option>
          <option value={2}>Part 2</option>
        </select>
      </label>
      <Field
        label="Topic"
        value={session.topic}
        onChange={(value) =>
          update((s) => {
            s.topic = value;
          })
        }
      />
      <Field
        label="Speaker"
        value={session.speaker ?? ""}
        onChange={(value) =>
          update((s) => {
            s.speaker = value;
          })
        }
      />
      {(["slides", "readings"] as const).map((kind) => (
        <div key={kind}>
          {session[kind]?.map((item, i) => (
            <div className="desk-row" key={i}>
              <Field
                label={kind === "slides" ? "Slides label" : "Material label"}
                value={item.label}
                onChange={(value) =>
                  update((s) => {
                    const row = s[kind]?.[i];
                    if (row) row.label = value;
                  })
                }
              />
              <Field
                label={kind === "slides" ? "Slides URL" : "Material URL"}
                value={item.href}
                onChange={(value) =>
                  update((s) => {
                    const row = s[kind]?.[i];
                    if (row) row.href = value;
                  })
                }
              />
              <button
                className="secondary"
                onClick={() =>
                  update((s) => {
                    s[kind]?.splice(i, 1);
                  })
                }
              >
                Remove link
              </button>
            </div>
          ))}
          <button
            className="secondary"
            onClick={() =>
              update((s) => {
                (s[kind] ??= []).push({ label: "", href: "" });
              })
            }
          >
            {kind === "slides" ? "Add slides" : "Add material"}
          </button>
        </div>
      ))}
      <Field
        label="Assignment"
        value={session.assignment?.label ?? ""}
        onChange={(value) =>
          update((s) => {
            if (value) s.assignment = { ...s.assignment, label: value };
            else delete s.assignment;
          })
        }
      />
      {session.assignment && (
        <Field
          label="Assignment URL (optional)"
          value={session.assignment.href ?? ""}
          onChange={(value) =>
            update((s) => {
              if (s.assignment) s.assignment.href = value || undefined;
            })
          }
        />
      )}
    </div>
  );
}

export function ScheduleEditor({
  weeks,
  update,
}: {
  weeks: Weeks;
  update: Mutate<Weeks>;
}) {
  return (
    <div>
      {weeks.map((week, w) => (
        <details key={w}>
          <summary>
            Week {week.week} · {week.focus}
          </summary>
          <Field
            label="Week focus"
            value={week.focus}
            onChange={(value) =>
              update((list) => {
                list[w].focus = value;
              })
            }
          />
          {week.meetings.map((meeting, m) => (
            <details key={m}>
              <summary>
                {meeting.date} · {meeting.title}
              </summary>
              <div className="desk-fields">
                {(["date", "title", "description"] as const).map((key) => (
                  <Field
                    key={key}
                    label={
                      key === "date"
                        ? "Meeting date"
                        : key === "title"
                          ? "Meeting title"
                          : "Description"
                    }
                    long={key === "description"}
                    value={meeting[key]}
                    onChange={(value) =>
                      update((list) => {
                        list[w].meetings[m][key] = value;
                      })
                    }
                  />
                ))}
                {meeting.sessions.map((session, s) => (
                  <details key={s}>
                    <summary>
                      {sessionHalf(meeting, s) === 1
                        ? "Part 1"
                        : "Part 2"}{" "}
                      · {session.topic || "New session"}
                    </summary>
                    <SessionFields
                      session={session}
                      half={sessionHalf(meeting, s)}
                      update={(change) =>
                        update((list) =>
                          change(list[w].meetings[m].sessions[s]),
                        )
                      }
                    />
                    <button
                      className="secondary"
                      onClick={() =>
                        update((list) => {
                          list[w].meetings[m].sessions.splice(s, 1);
                        })
                      }
                    >
                      Remove session
                    </button>
                  </details>
                ))}
                <button
                  className="secondary"
                  onClick={() =>
                    update((list) => {
                      const sessions = list[w].meetings[m].sessions;
                      sessions.push({
                        topic: "",
                        half: sessions.length ? 2 : 1,
                      });
                    })
                  }
                >
                  Add session
                </button>
                <label>
                  Move to week
                  <select
                    value={w}
                    onChange={(event) => {
                      const to = Number(event.target.value);
                      update((list) => {
                        list[to].meetings.push(
                          ...list[w].meetings.splice(m, 1),
                        );
                      });
                    }}
                  >
                    {weeks.map((target, i) => (
                      <option key={i} value={i}>
                        Week {target.week}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="desk-row">
                  <button
                    disabled={!m}
                    className="secondary"
                    onClick={() =>
                      update((list) => {
                        const meetings = list[w].meetings;
                        meetings.splice(m - 1, 0, ...meetings.splice(m, 1));
                      })
                    }
                  >
                    Move earlier
                  </button>
                  <button
                    className="secondary"
                    onClick={() =>
                      update((list) => {
                        list[w].meetings.splice(m, 1);
                      })
                    }
                  >
                    Remove meeting
                  </button>
                </div>
              </div>
            </details>
          ))}
          <button
            className="secondary"
            onClick={() =>
              update((list) => {
                list[w].meetings.push({
                  date: "",
                  title: "",
                  description: "",
                  sessions: [],
                });
              })
            }
          >
            Add meeting
          </button>
        </details>
      ))}
    </div>
  );
}
