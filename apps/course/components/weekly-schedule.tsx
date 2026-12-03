import type { CourseContent } from "../lib/course-content";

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
          const speakers = meeting.sessions.flatMap((session) =>
            session.speaker ? [session.speaker] : [],
          );
          return (
            <div className="meeting" key={index}>
              <p className="date">
                {date ? day : null}
                <strong>{date ?? day}</strong>
              </p>
              <div>
                <h4>{meeting.title}</h4>
                <p className="meeting-description">{meeting.description}</p>
                {speakers.length > 0 && (
                  <p className="meeting-speakers">
                    With {speakers.join(" · ")}
                  </p>
                )}
                {meeting.sessions.map((session, index) => (
                  <div className="meeting-resources" key={index}>
                    {session.topic !== meeting.title && (
                      <strong className="session-topic">{session.topic}</strong>
                    )}
                    {session.slides?.map((item) => (
                      <a
                        key={item.href}
                        href={item.href}
                        aria-label={`${session.topic} slides: ${item.label}`}
                      >
                        Slides · {item.label}
                      </a>
                    ))}
                    {session.readings?.map((item) => (
                      <a
                        key={item.href}
                        href={item.href}
                        aria-label={`${session.topic} optional reading: ${item.label}`}
                      >
                        Reading · {item.label}
                      </a>
                    ))}
                    {session.assignment && (
                      <span className="session-milestone">
                        <strong className="milestone-label">Milestone</strong>{" "}
                        {session.assignment.href ? (
                          <a href={session.assignment.href}>
                            {session.assignment.label}
                          </a>
                        ) : (
                          session.assignment.label
                        )}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  ));
}
