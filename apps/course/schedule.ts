type Material = { label: string; href: string };
type Session = {
  topic: string;
  speaker?: string;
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
export const weeks: Week[] = [
  {
    week: 1,
    focus: "Brewing & tasting",
    meetings: [
      {
        date: "Tue, Jan 5",
        title: "Introduction to sensory engineering",
        description:
          "What makes two people describe the same cup differently? We’ll use that question to introduce three ways to study perception: characterize it, predict it, and try to influence it. We’ll also discuss project ideas and the ethics of tasting experiments.",
        sessions: [
          {
            topic: "Introduction to sensory engineering",
            speaker: "Terry Kim",
          },
        ],
      },
      {
        date: "Thu, Jan 7",
        title: "Brewing variables & tasting workshop",
        description:
          "Trace how brewing choices change what ends up in the cup. Then compare coffees side by side and use the flavor wheel to put words to differences in taste and aroma.",
        sessions: [
          { topic: "Brewing variables & methods", speaker: "Kwanwoo Park" },
          { topic: "Tasting workshop", speaker: "Alex Tung" },
        ],
      },
    ],
  },
  {
    week: 2,
    focus: "Perception & methods",
    meetings: [
      {
        date: "Tue, Jan 12",
        title: "How the senses shape flavor",
        description:
          "Follow aroma and taste from the cup to the senses, then consider what else enters the picture: the color of a drink, the sounds around it, its temperature, and the way it feels in your mouth.",
        sessions: [
          { topic: "Smell & taste mechanisms", speaker: "Jas Brooks" },
          { topic: "Vision, audition & touch", speaker: "Josh McDermott" },
        ],
      },
      {
        date: "Thu, Jan 14",
        title: "Designing a perception experiment",
        description:
          "How would you isolate the effect of sound or color on a tasting? Explore ways to vary one cue and record a response, look at tools for prototyping, and pitch a question your team could investigate.",
        sessions: [
          { topic: "Perception research methods", speaker: "Preston Hess" },
          {
            topic: "Multimodal interactions",
            speaker: "Barry (George Howell)",
          },
          {
            topic: "Tech stack & case study",
            speaker: "Kwanwoo Park & Terry Kim",
            assignment: { label: "Project question pitch" },
          },
        ],
      },
    ],
  },
  {
    week: 3,
    focus: "Project studio",
    meetings: [
      {
        date: "Tue, Jan 19",
        title: "Project studio: choosing a method",
        description:
          "Bring your team’s question to studio. Decide what you can change or measure, check what equipment and time you’ll need, and work through a first test with the teaching team.",
        sessions: [{ topic: "Method refinement & prototyping" }],
      },
      {
        date: "Thu, Jan 21",
        title: "Midpoint demo & critique",
        description:
          "Share a work in progress and the evidence you have so far. Use the critique to narrow a claim, revise the prototype, or choose what to test next.",
        sessions: [
          { topic: "Studio critique", assignment: { label: "Midpoint demo" } },
        ],
      },
    ],
  },
  {
    week: 4,
    focus: "Final showcase",
    meetings: [
      {
        date: "Tue, Jan 26",
        title: "Preparing for the showcase",
        description:
          "Rehearse the demo and review the project write-up. Decide which observation, photo, or artifact will help someone who missed the tasting understand what you tried and learned.",
        sessions: [
          {
            topic: "Showcase preparation",
            assignment: { label: "Website / artifact check" },
          },
        ],
      },
      {
        date: "Thu, Jan 28",
        title: "Final presentations & demos",
        description:
          "Teams present their sensory experiments, prototypes, or tasting experiences. Show what you made, what the evidence suggests, and what you would change in another round.",
        sessions: [
          {
            topic: "Final presentations & demos",
            speaker: "Project teams",
            assignment: { label: "Final showcase" },
          },
        ],
      },
    ],
  },
];
