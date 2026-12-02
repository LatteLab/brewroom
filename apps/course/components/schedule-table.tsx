import { weeks } from "../schedule";

function Materials({ items }: { items?: { label: string; href: string }[] }) {
  if (!items?.length) return "—";
  return (
    <ul>
      {items.map((item) => (
        <li key={item.href}>
          <a href={item.href}>{item.label}</a>
        </li>
      ))}
    </ul>
  );
}

export function ScheduleTable() {
  return (
    <div
      className="schedule-scroll"
      role="region"
      aria-label="Class schedule table"
      tabIndex={0}
    >
      <table
        className="schedule-table"
        aria-labelledby="schedule-heading"
        aria-describedby="schedule-note"
      >
        <colgroup span={3} />
        <colgroup span={2} />
        <colgroup span={1} />
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              Date
            </th>
            <th scope="col" rowSpan={2}>
              Topics
            </th>
            <th scope="col" rowSpan={2}>
              Speaker
            </th>
            <th scope="colgroup" colSpan={2}>
              Course materials
            </th>
            <th scope="col" rowSpan={2}>
              Assignments
            </th>
          </tr>
          <tr>
            <th scope="col">Slides</th>
            <th scope="col">Optional readings</th>
          </tr>
        </thead>
        {weeks.map((week) => (
          <tbody key={week.week}>
            <tr className="week-band">
              <th scope="rowgroup" colSpan={6}>
                <span>Week {week.week}</span>
                {week.focus}
              </th>
            </tr>
            {week.meetings.map((meeting) =>
              meeting.sessions.map((session, index) => (
                <tr key={meeting.date + session.topic}>
                  {index === 0 && (
                    <td
                      className="meeting-date"
                      rowSpan={meeting.sessions.length}
                    >
                      {meeting.date}
                    </td>
                  )}
                  <th scope="row">{session.topic}</th>
                  <td>{session.speaker ?? "—"}</td>
                  <td>
                    <Materials items={session.slides} />
                  </td>
                  <td>
                    <Materials items={session.readings} />
                  </td>
                  <td>
                    {session.assignment?.href ? (
                      <a href={session.assignment.href}>
                        {session.assignment.label}
                      </a>
                    ) : (
                      (session.assignment?.label ?? "—")
                    )}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}
