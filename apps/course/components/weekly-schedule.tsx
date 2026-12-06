import type { CourseContent } from "../lib/course-content";

type Meeting = CourseContent["weeks"][number]["meetings"][number];
type Session = Meeting["sessions"][number];

const halves = [
  { half: 1, label: "Part 1" },
  { half: 2, label: "Part 2" },
] as const;

/** Which half a session belongs to. Older content has no `half`:
 * there the first session opens the meeting and the rest follow it. */
export function sessionHalf(meeting: Meeting, index: number): 1 | 2 {
  const session = meeting.sessions[index];
  if (session.half) return session.half;
  return meeting.sessions.some((item) => item.half) || index > 0 ? 2 : 1;
}

function SessionBlock({ session }: { session: Session }) {
  return (
    <div className="half-session">
      <h5>{session.topic}</h5>
      {session.speaker && <p className="half-speaker">{session.speaker}</p>}
      {(session.slides?.length ?? 0) > 0 && (
        <p className="half-links">
          <span className="half-label">Slides</span>
          {session.slides?.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-label={`${session.topic} slides: ${item.label}`}
            >
              {item.label}
            </a>
          ))}
        </p>
      )}
    </div>
  );
}

function Half({
  label,
  sessions,
}: {
  label?: string;
  sessions: Session[];
}) {
  const readings = sessions.flatMap((session) =>
    (session.readings ?? []).map((item) => ({ ...item, topic: session.topic })),
  );
  return (
    <section className="half" aria-label={label}>
      {label && <p className="half-kicker">{label}</p>}
      {sessions.length > 0 ? (
        sessions.map((session, index) => (
          <SessionBlock session={session} key={index} />
        ))
      ) : (
        <p className="half-tba">Topic to be announced</p>
      )}
      <div className="half-readings">
        <span className="half-label">Materials</span>
        {readings.length > 0 ? (
          <ul>
            {readings.map((item, index) => (
              <li key={index}>
                <a
                  href={item.href}
                  aria-label={`${item.topic} material: ${item.label}`}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <span className="half-pending">To be posted</span>
        )}
      </div>
    </section>
  );
}

export function WeeklySchedule({ weeks }: { weeks: CourseContent["weeks"] }) {
  return weeks.map((week) => (
    <section
      className="week"
      key={week.week}
      aria-labelledby={`week-${week.week}`}
    >
      <div className="week-title">
        <p className="kicker">Week {week.week}</p>
        <h3 id={`week-${week.week}`}>{week.focus}</h3>
      </div>
      <div>
        {week.meetings.map((meeting, index) => {
          const [day, date] = meeting.date.split(", ");
          return (
            <div className="meeting" key={index}>
              <p className="date">
                {date ? day : null}
                <strong>{date ?? day}</strong>
              </p>
              <div>
                <h4>{meeting.title}</h4>
                <p className="meeting-description">{meeting.description}</p>
                {meeting.sessions.some((session) => session.assignment) && (
                  <div className="meeting-milestones">
                    {meeting.sessions.flatMap((session, i) =>
                      session.assignment
                        ? [
                            <p className="session-milestone" key={i}>
                              <strong className="milestone-label">
                                Milestone
                              </strong>{" "}
                              {session.assignment.href ? (
                                <a href={session.assignment.href}>
                                  {session.assignment.label}
                                </a>
                              ) : (
                                session.assignment.label
                              )}
                            </p>,
                          ]
                        : [],
                    )}
                  </div>
                )}
                <div
                  className={
                    meeting.sessions.length > 1 ? "halves" : "halves single"
                  }
                >
                  {meeting.sessions.length <= 1 ? (
                    <Half sessions={meeting.sessions} />
                  ) : (
                    halves.map(({ half, label }) => (
                    <Half
                      key={half}
                      label={label}
                      sessions={meeting.sessions.filter(
                        (_, i) => sessionHalf(meeting, i) === half,
                      )}
                    />
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  ));
}
