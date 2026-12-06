type Material = { label: string; href: string };
type Session = {
  topic: string;
  speaker?: string;
  half?: 1 | 2;
  slides?: Material[];
  readings?: Material[];
  assignment?: { label: string; href?: string };
};
type Week = {
  week: number;
  focus: string;
  meetings: {
    date: string;
    title: string;
    description: string;
    sessions: Session[];
  }[];
};

// Keep the syllabus dates. The staff planning notes name the tentative speakers.
// Lecture days have two talks of about an hour: Part 1 (`half: 1`) and Part 2 (`half: 2`).
export const weeks: Week[] = [
  {
    week: 1,
    focus: "Brewing & Tasting",
    meetings: [
      {
        date: "Tue, Jan 5",
        title: "Introduction to Sensory Engineering",
        description:
          "What makes two people describe the same cup differently? We’ll use that question to introduce three ways to study perception: characterize it, predict it, and try to influence it. We’ll also discuss project ideas and the ethics of tasting experiments.",
        sessions: [
          {
            topic: "Introduction to Sensory Engineering",
            speaker: "Terry Kim",
            half: 1,
          },
          {
            topic: "Brewing Variables & Methods",
            speaker: "Kwanwoo Park",
            half: 2,
          },
        ],
      },
      {
        date: "Thu, Jan 7",
        title: "Brewing Variables & Tasting Workshop",
        description:
          "Trace how brewing choices change what ends up in the cup. Then compare coffees side by side and use the flavor wheel to put words to differences in taste and aroma.",
        sessions: [
          {
            topic: "Tech Stack & Case Study",
            speaker: "Kwanwoo Park & Terry Kim",
            half: 1,
          },
          { topic: "Tasting Workshop", speaker: "Alex Tung", half: 2 },
        ],
      },
    ],
  },
  {
    week: 2,
    focus: "Perception & Methods",
    meetings: [
      {
        date: "Tue, Jan 12",
        title: "How the Senses Shape Flavor",
        description:
          "Follow aroma and taste from the cup to the senses, then consider what else enters the picture: the color of a drink, the sounds around it, its temperature, and the way it feels in your mouth.",
        sessions: [
          {
            topic: "Smell & Taste Mechanisms",
            speaker: "Jas Brooks",
            half: 1,
          },
          {
            topic: "Vision, Audition & Touch",
            speaker: "Josh McDermott",
            half: 2,
          },
        ],
      },
      {
        date: "Thu, Jan 14",
        title: "Designing a Perception Experiment",
        description:
          "How would you isolate the effect of sound or color on a tasting? Explore ways to vary one cue and record a response, look at tools for prototyping, and pitch a question your team could investigate.",
        sessions: [
          {
            topic: "Perception Research Methods",
            speaker: "Preston Hess",
            half: 1,
            assignment: { label: "Project question pitch" },
          },
          {
            topic: "Multimodal Interactions",
            speaker: "Barry (George Howell)",
            half: 2,
          },
        ],
      },
    ],
  },
  {
    week: 3,
    focus: "Project Studio",
    meetings: [
      {
        date: "Tue, Jan 19",
        title: "Project Studio: Choosing a Method",
        description:
          "Bring your team’s question to studio. Decide what you can change or measure, check what equipment and time you’ll need, and work through a first test with the teaching team.",
        sessions: [{ topic: "Method Refinement & Prototyping" }],
      },
      {
        date: "Thu, Jan 21",
        title: "Midpoint Demo & Critique",
        description:
          "Share a work in progress and the evidence you have so far. Use the critique to narrow a claim, revise the prototype, or choose what to test next.",
        sessions: [
          { topic: "Studio Critique", assignment: { label: "Midpoint demo" } },
        ],
      },
    ],
  },
  {
    week: 4,
    focus: "Final Showcase",
    meetings: [
      {
        date: "Tue, Jan 26",
        title: "Preparing for the Showcase",
        description:
          "Rehearse the demo and review the project write-up. Decide which observation, photo, or artifact will help someone who missed the tasting understand what you tried and learned.",
        sessions: [
          {
            topic: "Showcase Preparation",
            assignment: { label: "Website / artifact check" },
          },
        ],
      },
      {
        date: "Thu, Jan 28",
        title: "Final Presentations & Demos",
        description:
          "Teams present their sensory experiments, prototypes, or tasting experiences. Show what you made, what the evidence suggests, and what you would change in another round.",
        sessions: [
          {
            topic: "Final Presentations & Demos",
            speaker: "Project teams",
            assignment: { label: "Final showcase" },
          },
        ],
      },
    ],
  },
];
