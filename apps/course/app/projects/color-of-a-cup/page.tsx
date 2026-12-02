import type { Metadata } from "next";
import Link from "next/link";
import { CourseImage } from "../../../components/course-image";

export const metadata: Metadata = {
  title: "The color of a cup · Sample project",
};

export default function ColorOfACup() {
  return (
    <article className="wrap article">
      <Link prefetch={false} className="back" href="/projects">
        <span aria-hidden="true">←</span> Course projects
      </Link>
      <header className="article-title">
        <p className="kicker">
          Engineering the Senses <span>/</span> Sample project
        </p>
        <h1>
          The color <em>of a cup</em>
        </h1>
        <p className="lede">
          Could the color around a cup change how sweet the same coffee tastes?
        </p>
        <p className="article-meta">
          IAP 2027 <span>·</span> Proposed experiment
        </p>
      </header>
      <figure className="article-photo">
        <CourseImage
          file="rainbow-flight.webp"
          alt="A row of glass servers, tasting cups, and colorful illustrated cards at a Latte Lab tasting."
          width={1600}
          height={1200}
          preload
        />
        <figcaption>
          <span>Tasting flight at Latte Lab’s Taste the Rainbow</span>
          <span>Nov 2026</span>
        </figcaption>
      </figure>
      <div className="article-grid">
        <aside>
          <p className="kicker">On this page</p>
          <nav aria-label="Article sections">
            <a href="#question">The question</a>
            <a href="#method">Tasting setup</a>
            <a href="#evidence">What we’d look for</a>
          </nav>
        </aside>
        <div className="story">
          <section id="question">
            <h2>The question</h2>
            <p>
              At Latte Lab’s Taste the Rainbow event, small cups of coffee sat
              alongside brightly colored tasting cards. That arrangement
              suggests a question for this course. If we move just the card,
              does the coffee taste different?
            </p>
            <p>
              This sample sketches a possible team project for IAP. The
              photographs document the earlier club tasting. The experiment
              below has yet to be run.
            </p>
          </section>
          <section id="method">
            <h2>Tasting setup</h2>
            <ol>
              <li>
                <strong>Brew one batch.</strong> Pour equal portions into
                identical cups and serve them at the same temperature.
              </li>
              <li>
                <strong>Change the background.</strong> Place each cup on a
                different solid-color card. Vary the order across tasters, and
                leave flavor names off the cards.
              </li>
              <li>
                <strong>Record an impression.</strong> Ask volunteers to rate
                perceived sweetness on the same scale and describe what they
                noticed.
              </li>
            </ol>
          </section>
          <section id="evidence">
            <h2>What we’d look for</h2>
            <p>
              Compare each taster’s ratings across colors. A paired plot would
              show whether people move in the same direction or disagree. Record
              serving order and cooling time alongside the ratings so the team
              can consider other explanations.
            </p>
            <p>
              A final post would add the observations, the limits of a small
              tasting, and one change the team would make for a second round.
            </p>
          </section>
          <Link prefetch={false} className="text-link" href="/projects">
            Back to course projects <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
