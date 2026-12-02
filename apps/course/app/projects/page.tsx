import type { Metadata } from "next";
import Link from "next/link";
import { CourseImage } from "../../components/course-image";
import { sampleProject } from "../../paths";

export const metadata: Metadata = { title: "Course projects" };

export default function Projects() {
  return (
    <div className="wrap projects">
      <p className="kicker">
        Engineering the Senses <span>/</span> IAP 2027
      </p>
      <h1>
        Course <em>projects</em>
      </h1>
      <p className="lede">
        Teams of two to four will investigate a sensory question, try a method,
        and share what they learn. The final showcase brings together
        experiments, prototypes, and tasting experiences.
      </p>
      <Link prefetch={false} className="feature" href={sampleProject}>
        <CourseImage
          file="rainbow-cards.webp"
          alt="A cup of coffee beside a spread of illustrated tasting cards."
          width={1200}
          height={1600}
        />
        <div>
          <p className="kicker">Sample project</p>
          <h2>
            The color
            <br />
            of a cup
          </h2>
          <p>
            Could the color around a cup change how sweet the same coffee
            tastes?
          </p>
          <span className="text-link">
            Read the sample <span aria-hidden="true">→</span>
          </span>
        </div>
      </Link>
    </div>
  );
}
