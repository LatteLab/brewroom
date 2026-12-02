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
  meetings: { date: string; sessions: Session[] }[];
};

// Keep the syllabus dates. The staff planning notes name the tentative speakers.
export const weeks: Week[] = [
  {
    week: 1,
    focus: "Brewing & tasting",
    meetings: [
      {
        date: "Tue, Jan 5",
        sessions: [
          {
            topic: "Introduction to sensory engineering",
            speaker: "Terry Kim",
          },
        ],
      },
      {
        date: "Thu, Jan 7",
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
        sessions: [
          { topic: "Smell & taste mechanisms", speaker: "Jas Brooks" },
          { topic: "Vision, audition & touch", speaker: "Josh McDermott" },
        ],
      },
      {
        date: "Thu, Jan 14",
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
        sessions: [{ topic: "Method refinement & prototyping" }],
      },
      {
        date: "Thu, Jan 21",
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
        sessions: [
          {
            topic: "Showcase preparation",
            assignment: { label: "Website / artifact check" },
          },
        ],
      },
      {
        date: "Thu, Jan 28",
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
