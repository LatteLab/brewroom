import type { Metadata } from "next";
import { currentMember } from "../../lib/access";
import { initialCourse } from "../../lib/course-content";
import { publishedCourse } from "../../lib/content-store";
import Link from "next/link";
import { CourseImage } from "../../components/course-image";
import { sampleProject } from "../../paths";

export const metadata: Metadata = { title: "Course projects" };

export default async function Projects() {
  const member = await currentMember();
  const brief = member ? (await publishedCourse()).projectBrief : initialCourse.projectBrief;
  return (
    <div className="wrap projects">
      <p className="kicker">
        Engineering the Senses <span>/</span> IAP 2027
      </p>
      <h1>
        Course <em>projects</em>
      </h1>
      {member && <h2>Project brief</h2>}
      <p className="lede">{brief}</p>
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
