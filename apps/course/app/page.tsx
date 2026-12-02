import Link from "next/link";
import { CourseImage } from "../components/course-image";
import { instructors, weeks } from "../content";
import { syllabus } from "../paths";

export default function Home() {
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
              <em>the Senses</em>
            </h1>
            <p className="subtitle">Coffee as an Experimental Playground</p>
            <div className="hero-actions">
              <a className="button" href="#schedule">
                Class schedule <span aria-hidden="true">↓</span>
              </a>
              <a className="text-link" href={syllabus}>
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
            <dd>
              Tue &amp; Thu <span>·</span> 1–3 pm
            </dd>
          </div>
          <div>
            <dt>Room</dt>
            <dd>32-144</dd>
          </div>
          <div>
            <dt>Credit</dt>
            <dd>
              3 units <span>·</span> Pass/Fail
            </dd>
          </div>
          <div>
            <dt>Prerequisites</dt>
            <dd>None</dd>
          </div>
        </dl>
        <section id="overview" className="section overview">
          <div>
            <p className="kicker">Course overview</p>
            <h2>
              What shapes
              <br /> a cup of coffee?
            </h2>
          </div>
          <div className="prose">
            <p>
              How can we characterize, predict, and influence human sensory
              experience? In 6.S190, coffee is our shared experimental system.
              We’ll taste, measure, build, and test how chemistry, sound, color,
              and context change what we perceive.
            </p>
            <p>
              Work in a small team to design an experiment, prototype, or
              tasting experience for the final showcase. Students from any
              background are welcome, and you can participate without drinking
              coffee or consuming caffeine.
            </p>
            <Link className="text-link" href="/projects">
              Explore course projects <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      </div>
      <section id="schedule" className="schedule section">
        <div className="wrap">
          <div className="section-top">
            <div>
              <p className="kicker">January 2027</p>
              <h2>Class schedule</h2>
            </div>
            <p className="schedule-note">
              Tentative schedule · Lecture order may change.
            </p>
          </div>
          <div className="weeks">
            {weeks.map((w) => (
              <section
                className="week"
                key={w.week}
                aria-labelledby={`week-${w.week}`}
              >
                <div className="week-title">
                  <p className="kicker">Week {w.week}</p>
                  <h3 id={`week-${w.week}`}>{w.focus}</h3>
                </div>
                <div>
                  {w.meetings.map((m) => (
                    <div key={m.date} className="meeting">
                      <p className="date">
                        {m.day}
                        <strong>{m.date}</strong>
                      </p>
                      <div>
                        <h4>{m.topic}</h4>
                        <p>{m.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </section>
      <div className="wrap">
        <section className="section team">
          <div>
            <p className="kicker">Course information</p>
            <h2>Teaching team</h2>
            <p>Office / coffee hours are TBD.</p>
          </div>
          <div>
            <div className="people">
              {instructors.map((person) => (
                <div className="person" key={person.email}>
                  <CourseImage
                    file={person.photo + ".webp"}
                    width={64}
                    height={64}
                    alt=""
                  />
                  <div>
                    <h3>{person.name}</h3>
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
                  Jas Brooks <small>Faculty sponsor</small>
                </h3>
                <a href="mailto:jasb@mit.edu">jasb@mit.edu</a>
              </div>
            </div>
          </div>
        </section>
        <section className="section policies">
          <h2>Course policies</h2>
          <div>
            <details>
              <summary>Grading &amp; participation</summary>
              <p>
                The class is Pass/Fail. Reasonable effort toward the final
                project earns a passing grade. Project development, feedback,
                and the final showcase are central to the course.
              </p>
            </details>
            <details>
              <summary>Working with AI</summary>
              <p>
                You’ll learn to use AI assistants for parts of your project.
                Work in steps you understand, disclose material AI
                contributions, and write the final blog post in your own voice
                for other people to read.
              </p>
            </details>
            <details>
              <summary>Logistics &amp; accessibility</summary>
              <p>
                Look for announcements on the course site and Canvas. Email the
                instructors about logistics, missed sessions, or sensory and
                dietary accommodations. Decaf, observation, and analysis roles
                are among the ways to participate.
              </p>
            </details>
          </div>
        </section>
      </div>
    </>
  );
}
