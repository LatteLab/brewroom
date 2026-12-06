import Link from "next/link";
import { CourseImage } from "../components/course-image";
import { WeeklySchedule } from "../components/weekly-schedule";
import { publishedCourse } from "../lib/content-store";

export default async function Home() {
  const course = await publishedCourse();
  return (
    <>
      <div className="wrap">
        <section className="hero" aria-labelledby="course-title">
          <div className="hero-copy">
            <p className="kicker">
              <span className="term-dot" /> MIT EECS <span>/</span> 6.S190{" "}
              <span>/</span> IAP 2027
            </p>
            <h1 id="course-title">
              Engineering
              <br />
              the Senses
            </h1>
            <p className="subtitle">Coffee as an Experimental Playground</p>
            <div className="hero-actions">
              <a className="button" href="#schedule">
                Class schedule <span aria-hidden="true">↓</span>
              </a>
              <a className="text-link" href={course.syllabus}>
                Read the syllabus <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
          <figure className="hero-figure">
            <div className="print">
              <CourseImage
                file="rainbow-kettles.webp"
                alt="Two hands pour from pink and green kettles into neighboring coffee drippers."
                width={1067}
                height={1600}
                preload
              />
            </div>
            <figcaption>
              <span>Taste the Rainbow, Latte Lab</span>
              <span>Nov 2026</span>
            </figcaption>
          </figure>
        </section>
        <dl className="facts">
          <div>
            <dt>Meets</dt>
            <dd>{course.meets}</dd>
          </div>
          <div>
            <dt>Room</dt>
            <dd>{course.room}</dd>
          </div>
          <div>
            <dt>Credit</dt>
            <dd>{course.credit}</dd>
          </div>
          <div>
            <dt>Prerequisites</dt>
            <dd>{course.prerequisites}</dd>
          </div>
        </dl>
        <section id="overview" className="section overview">
          <div>
            <p className="kicker">Course overview</p>
            <h2>
              What Shapes
              <br /> a Cup of Coffee?
            </h2>
          </div>
          <div className="prose">
            <p>{course.overview}</p>
            <p>{course.participation}</p>
            <Link prefetch={false} className="text-link" href="/projects">
              Explore course projects <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
        <section className="section team">
          <div>
            <p className="kicker">Course information</p>
            <h2>Teaching Team</h2>
            <p>{course.officeHours}</p>
          </div>
          <div>
            <div className="people">
              {course.instructors.map((person) => (
                <div className="person" key={person.email}>
                  <CourseImage
                    file={person.photo + ".webp"}
                    width={64}
                    height={64}
                    alt=""
                  />
                  <div>
                    <h3>
                      {person.website ? (
                        <a href={person.website} rel="noopener">
                          {person.name}
                        </a>
                      ) : (
                        person.name
                      )}
                    </h3>
                    <a href={`mailto:${person.email}`}>{person.email}</a>
                  </div>
                </div>
              ))}
            </div>
            <div className="person sponsor">
              <CourseImage
                file="jas-brooks.webp"
                width={52}
                height={52}
                alt=""
              />
              <div>
                <h3>
                  <a href="https://jasbrooks.net" rel="noopener">
                    Jas Brooks
                  </a>{" "}
                  <small>Faculty sponsor</small>
                </h3>
                <a href="mailto:jasb@mit.edu">jasb@mit.edu</a>
              </div>
            </div>
          </div>
        </section>
      </div>
      {course.announcements.length > 0 && <section className="wrap section">
        <h2>Announcements</h2>
        {[...course.announcements].sort((a, b) => b.date.localeCompare(a.date)).map((item, index) =>
          <article key={index}><time dateTime={item.date}>{item.date}</time><h3>{item.title}</h3><p>{item.body}</p></article>)}
      </section>}
      <section id="schedule" className="schedule section">
        <div className="wrap">
          <div className="section-top">
            <div>
              <p className="kicker">January 2027</p>
              <h2 id="schedule-heading">Class Schedule</h2>
            </div>
            <p className="schedule-note" id="schedule-note">
              Topics and speakers are tentative.
            </p>
          </div>
          <WeeklySchedule weeks={course.weeks} />
        </div>
      </section>
      <div className="wrap">
        <section className="section policies">
          <h2>Course Policies</h2>
          <div>
            <details>
              <summary>Grading &amp; Participation</summary>
              <p>{course.grading}</p>
            </details>
            <details>
              <summary>Working with AI</summary>
              <ul className="policy-list">
                {course.ai
                  .split("\n")
                  .map((line) => line.replace(/^\s*[-•]\s*/, "").trim())
                  .filter(Boolean)
                  .map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
              </ul>
            </details>
            <details>
              <summary>Logistics &amp; Accessibility</summary>
              <p>{course.logistics}</p>
            </details>
          </div>
        </section>
      </div>
    </>
  );
}
