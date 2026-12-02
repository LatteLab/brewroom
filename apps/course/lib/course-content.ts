import { z } from "zod";
import { instructors } from "../content";
import { weeks } from "../schedule";
import { syllabus } from "../paths";

const shortText = z.string().trim().min(1).max(250);
const paragraph = z.string().trim().min(1).max(6000);
const webLink = z.url({ protocol: /^https?$/ }).max(2048);
const material = z.object({ label: shortText, href: webLink });
const session = z.object({
  topic: shortText,
  speaker: z.string().trim().max(250).optional(),
  slides: z.array(material).max(30).optional(),
  readings: z.array(material).max(30).optional(),
  assignment: z
    .object({ label: shortText, href: webLink.optional() })
    .optional(),
});
const week = z.object({
  week: z.number().int().positive(),
  focus: shortText,
  meetings: z
    .array(
      z.object({
        date: shortText,
        title: shortText,
        description: paragraph,
        sessions: z.array(session).max(30),
      }),
    )
    .max(40),
});
export const courseSchema = z.object({
  overview: paragraph,
  participation: paragraph,
  meets: shortText,
  room: shortText,
  credit: shortText,
  prerequisites: shortText,
  officeHours: shortText,
  instructors: z
    .array(
      z.object({
        name: shortText,
        email: z.email().max(254),
        photo: z
          .string()
          .refine(
            (value) => instructors.some((person) => person.photo === value),
            "Choose a course portrait.",
          ),
      }),
    )
    .min(1)
    .max(20)
    .default(instructors),
  grading: paragraph,
  ai: paragraph,
  logistics: paragraph,
  projectBrief: paragraph,
  syllabus: z.union([z.literal(syllabus), webLink]),
  announcements: z
    .array(z.object({ date: z.iso.date(), title: shortText, body: paragraph }))
    .max(100),
  weeks: z.array(week).min(1).max(30),
});
export type CourseContent = z.infer<typeof courseSchema>;
export const initialCourse: CourseContent = {
  overview:
    "How can we characterize, predict, and influence human sensory experience? In 6.S190, coffee is our shared experimental system. We’ll taste, measure, build, and test how chemistry, sound, color, and context change what we perceive.",
  participation:
    "Work in a small team to design an experiment, prototype, or tasting experience for the final showcase. Students from any background are welcome, and you can participate without drinking coffee or consuming caffeine.",
  meets: "Tue & Thu · 1–3 pm",
  room: "32-144",
  credit: "3 units · Pass/Fail",
  prerequisites: "None",
  officeHours: "Office / coffee hours are TBD.",
  instructors,
  grading:
    "The class is Pass/Fail. Reasonable effort toward the final project earns a passing grade. Project development, feedback, and the final showcase are central to the course.",
  ai: "You’ll learn to use AI assistants for parts of your project. Work in steps you understand, disclose material AI contributions, and write the final blog post in your own voice for other people to read.",
  logistics:
    "Look for announcements on the course site and Canvas. Email the instructors about logistics, missed sessions, or sensory and dietary accommodations. Decaf, observation, and analysis roles are among the ways to participate.",
  projectBrief:
    "Teams of two to four will investigate a sensory question, try a method, and share what they learn. The final showcase brings together experiments, prototypes, and tasting experiences.",
  announcements: [],
  weeks,
  syllabus,
};
