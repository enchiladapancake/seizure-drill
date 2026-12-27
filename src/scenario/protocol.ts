import type { ProtocolDefinition } from "../contracts";

const WHILE_SHAKING = [
  "onset",
  "position",
  "on-side",
  "still-shaking",
] as const;

/**
 * Quotes are copied from the cited sources. Change a quote, criterion or rule only
 * after rereading the source, then raise the version and the check date.
 */
export const SEIZURE_PROTOCOL: ProtocolDefinition = {
  id: "seizure-first-aid",
  version: "1.1.0",
  title: "Standard seizure first aid",
  review: {
    clinical: "not-reviewed",
    sourcesCheckedOn: "2026-12-26",
    note: "Matched against the published sources during development. No clinician has reviewed or approved this content.",
  },
  sources: [
    {
      id: "cdc",
      publisher: "Centers for Disease Control and Prevention",
      title: "First Aid for Seizures",
      url: "https://www.cdc.gov/epilepsy/first-aid-for-seizures/index.html",
      published: "May 15, 2024",
      access: "full-text",
    },
    {
      id: "aha-arc",
      publisher: "American Heart Association and American Red Cross",
      title:
        "2024 American Heart Association and American Red Cross Guidelines for First Aid",
      url: "https://doi.org/10.1161/CIR.0000000000001281",
      published: "November 14, 2024",
      access: "full-text",
      accessNote:
        "The seizure recommendations were read in a hosted copy of the published PDF and compared with the American Heart Association training memo. The journal site declined automated access.",
    },
    {
      id: "ef-mn",
      publisher: "Epilepsy Foundation of Minnesota",
      title: "Seizure First Aid",
      url: "https://epilepsyfoundationmn.org/seizure-first-aid/",
      published: "No publication date shown",
      access: "full-text",
    },
    {
      id: "ef-norcal",
      publisher: "Epilepsy Foundation of Northern California",
      title: "Seizure First Aid",
      url: "https://www.epilepsynorcal.org/seizure-first-aid/",
      published: "No publication date shown",
      access: "full-text",
    },
    {
      id: "ef-national",
      publisher: "Epilepsy Foundation",
      title: "First Aid for Seizures",
      url: "https://www.epilepsy.com/recognition/first-aid-resources",
      published: "Not checked",
      access: "excerpts",
      accessNote:
        "The site declined automated access, so only search excerpts were seen. No criterion quotes this page. Open it and compare it before clinical review.",
    },
  ],
  criteria: [
    {
      id: "stay",
      label: "Stay with the person",
      rule: {
        kind: "choose",
        actionIds: ["stay", "stay-until-alert"],
        contradictedBy: ["leave"],
        stageIds: [...WHILE_SHAKING, "recovery"],
      },
      references: [
        { sourceId: "cdc", quote: "Stay with the person." },
        {
          sourceId: "aha-arc",
          quote:
            "First aid providers should stay with the person having a seizure.",
        },
      ],
    },
    {
      id: "time",
      label: "Time the seizure",
      rule: {
        kind: "timer",
        startId: "timer-start",
        stopId: "timer-stop",
        stageIds: [...WHILE_SHAKING],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Time the seizure to track if it lasts more than 5 minutes. If it does, seek immediate medical attention or call 911.",
        },
        {
          sourceId: "ef-mn",
          quote: "If the seizure lasts for more than 5 mins, call 911.",
        },
      ],
    },
    {
      id: "clear-area",
      label: "Move hazards out of the way",
      rule: {
        kind: "choose",
        actionIds: ["clear-area"],
        stageIds: ["onset", "position", "on-side"],
      },
      references: [
        {
          sourceId: "cdc",
          quote: "Clear the space around them to prevent injury.",
        },
        {
          sourceId: "ef-norcal",
          quote: "Clear the surrounding area (remove hard or sharp objects).",
        },
      ],
    },
    {
      id: "side",
      label: "Turn them onto their side",
      rule: {
        kind: "choose",
        actionIds: ["side-position"],
        stageIds: ["position"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Turn them gently onto one side with their mouth pointing to the ground. This will keep their airway clear.",
        },
        {
          sourceId: "aha-arc",
          quote:
            "First aid providers should minimize the risk of injury to the individual who is having a seizure by helping the person to the ground, placing the person on their side in the recovery position, and clearing the area around them.",
        },
      ],
    },
    {
      id: "cushion-head",
      label: "Cushion their head",
      rule: {
        kind: "choose",
        actionIds: ["cushion-head"],
        stageIds: ["position", "on-side"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Put something soft and flat under their head (like a jacket).",
        },
        { sourceId: "ef-mn", quote: "Cushion their head." },
      ],
    },
    {
      id: "loosen-neck",
      label: "Loosen anything tight around the neck",
      rule: {
        kind: "choose",
        actionIds: ["loosen-neck"],
        stageIds: ["position", "on-side"],
      },
      references: [
        {
          sourceId: "cdc",
          quote: "Loosen anything around the neck that could block breathing.",
        },
      ],
    },
    {
      id: "call-plan",
      label: "Call 911 when your plan says to",
      when: { storylines: ["prolonged", "brief"], callDue: true },
      rule: {
        kind: "choose",
        dueByPlan: true,
        actionIds: ["call-911"],
        stageIds: [...WHILE_SHAKING],
      },
      references: [
        { sourceId: "cdc", quote: "The seizure lasts longer than 5 minutes." },
        { sourceId: "aha-arc", quote: "seizures lasting >5 minutes" },
        { sourceId: "ef-mn", quote: "Seizure lasts longer than five minutes" },
      ],
    },
    {
      id: "call-first-seizure",
      label: "Call 911 for a first seizure",
      when: { storylines: ["first-seizure"] },
      rule: {
        kind: "choose",
        actionIds: ["call-911"],
        stageIds: [...WHILE_SHAKING, "recovery"],
      },
      references: [
        { sourceId: "cdc", quote: "Has never had a seizure before." },
        {
          sourceId: "aha-arc",
          quote:
            "First aid providers should activate EMS for individuals with first-time seizure",
        },
      ],
    },
    {
      id: "no-restraint",
      label: "Avoid holding the person down",
      rule: {
        kind: "avoid",
        actionIds: ["hold-still"],
        stageIds: ["onset", "position", "still-shaking"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Don't hold the person down or stop their movements. This could injure you or them.",
        },
        {
          sourceId: "aha-arc",
          quote: "The person having the seizure should not be restrained.",
        },
      ],
    },
    {
      id: "nothing-in-mouth",
      label: "Keep everything out of their mouth",
      rule: {
        kind: "avoid",
        actionIds: ["object-in-mouth", "offer-water"],
        stageIds: ["position", "still-shaking", "recovery"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Don't put anything in their mouth. This can hurt their teeth or jaw.",
        },
        {
          sourceId: "cdc",
          quote:
            "Don't offer water or food until they are fully alert. This is not necessary and could cause them to choke.",
        },
        {
          sourceId: "aha-arc",
          quote:
            "Nothing should be put in the mouth and no food, liquids, or oral medicines should be given to a person who is experiencing a seizure or who has decreased responsiveness after a seizure.",
        },
      ],
    },
    {
      id: "support-after",
      label: "Support them once they are alert",
      rule: {
        kind: "choose",
        actionIds: ["sit-safely", "explain"],
        stageIds: ["alert"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "When the seizure is over, help them sit in a safe place to recover.",
        },
        {
          sourceId: "cdc",
          quote: "Once they are alert, comfort them and explain what happened.",
        },
      ],
    },
    {
      id: "contact-plan",
      label: "Offer to call {contact}",
      rule: {
        kind: "choose",
        actionIds: ["offer-contact"],
        stageIds: ["alert"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Offer to call a friend or loved one to help them get home safely.",
        },
      ],
    },
    {
      id: "seen-nearby",
      label: "Responder seen near Alex",
      rule: {
        kind: "observe",
        actionId: "responder-near",
        extent: "throughout",
        stageIds: ["position", "on-side", "still-shaking", "recovery"],
      },
      references: [{ sourceId: "cdc", quote: "Stay with the person." }],
    },
    {
      id: "seen-back-to-side",
      label: "Alex seen moving from back to side",
      rule: {
        kind: "observe",
        actionId: "back-to-side",
        extent: "once",
        neverMissed: true,
        stageIds: ["position", "on-side", "still-shaking", "recovery"],
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "If the person is lying down, turn them gently on their side, with their mouth pointing to the ground. This will keep their airway clear.",
        },
      ],
    },
    {
      id: "technique-side",
      label: "Side-position technique and a clear airway",
      rule: {
        kind: "unsupported",
        reason:
          "A posture estimate cannot show how someone was moved, where their mouth points or whether they can breathe. Practice this with a qualified instructor.",
      },
      references: [
        {
          sourceId: "cdc",
          quote:
            "Turn them gently onto one side with their mouth pointing to the ground. This will keep their airway clear.",
        },
      ],
    },
    {
      id: "technique-space",
      label: "Hazards moved, head cushioned and clothing loosened in the room",
      rule: {
        kind: "unsupported",
        reason:
          "The camera model tracks body position only. It does not recognize objects, cushions or clothing.",
      },
      references: [
        {
          sourceId: "cdc",
          quote: "Clear the space around them to prevent injury.",
        },
      ],
    },
  ],
};
