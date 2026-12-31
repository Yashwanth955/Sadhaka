// Auto-generated canonical rules data module
export const canonicalRules = {
  "rulesVersion": "v1.0.0",
  "effectiveDate": "2026-10-25",
  "methodology": "provisional_rules",
  "methodologyDescription": "Multi-Attribute Utility Theory (MAUT) with evidence-backed physiological weighting. Normalizes raw physical measurements into utility values [0, 100] and computes weighted domain fit without fabricating athletic success probabilities.",
  "disclaimer": "This provisional recommendation represents a physical fitness attribute match against documented physiological demands of sports. It is NOT a prediction or probability of athletic success. Technical skill, coaching, tactics, cognitive processing, psychological resilience, and long-term deliberate practice are essential determinants of sports achievement.",
  "sports": {
    "cricket": {
      "sportId": "cricket",
      "sportName": "Cricket",
      "requiredDomains": [
        "Speed",
        "Power"
      ],
      "essentialTests": [
        "thirtyMeterSprint",
        "verticalJump"
      ],
      "optionalTests": [
        "pushUps",
        "squats",
        "reactionTest",
        "singleLegBalance",
        "shoulderMobility",
        "medicineBallThrow",
        "fiveTenFiveShuttleRun",
        "endurance1600m"
      ],
      "attributeWeights": {
        "thirtyMeterSprint": 0.25,
        "verticalJump": 0.15,
        "medicineBallThrow": 0.15,
        "reactionTest": 0.15,
        "fiveTenFiveShuttleRun": 0.15,
        "shoulderMobility": 0.1,
        "singleLegBalance": 0.05
      },
      "rationale": "Fast bowling, boundary running, and reflex fielding require high sprint acceleration, explosive shoulder power, multidirectional deceleration, and hand-eye reaction.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 26",
        "Sports Medicine Australia Cricket Screening Guidelines (2019)"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "football": {
      "sportId": "football",
      "sportName": "Football",
      "requiredDomains": [
        "Speed",
        "Agility"
      ],
      "essentialTests": [
        "thirtyMeterSprint",
        "fiveTenFiveShuttleRun"
      ],
      "optionalTests": [
        "beepTest",
        "sixHundredMeterRun",
        "endurance1600m",
        "verticalJump",
        "squats",
        "fourByTenShuttle",
        "reactionTest"
      ],
      "attributeWeights": {
        "thirtyMeterSprint": 0.25,
        "fiveTenFiveShuttleRun": 0.25,
        "beepTest": 0.2,
        "verticalJump": 0.15,
        "fourByTenShuttle": 0.15
      },
      "rationale": "Football requires repeat-sprint ability, rapid change of direction in tight spaces, high aerobic recovery (VO2 max), and aerial takeoff power.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 94-96",
        "FIFA Medical Assessment and Research Centre (F-MARC) Physical Profiling"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "hockey": {
      "sportId": "hockey",
      "sportName": "Hockey",
      "requiredDomains": [
        "Agility",
        "Speed"
      ],
      "essentialTests": [
        "lateralMovement",
        "fiveTenFiveShuttleRun"
      ],
      "optionalTests": [
        "thirtyMeterSprint",
        "beepTest",
        "verticalJump",
        "squats",
        "plank",
        "reactionTest",
        "endurance1600m"
      ],
      "attributeWeights": {
        "lateralMovement": 0.25,
        "fiveTenFiveShuttleRun": 0.2,
        "thirtyMeterSprint": 0.2,
        "beepTest": 0.2,
        "plank": 0.15
      },
      "rationale": "Field hockey involves low-crouch acceleration, rapid lateral shuffling, dominant core anti-rotation, and continuous interval aerobic endurance.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 125-127",
        "International Hockey Federation (FIH) Junior Physical Standards"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "badminton": {
      "sportId": "badminton",
      "sportName": "Badminton",
      "requiredDomains": [
        "Agility",
        "Reaction"
      ],
      "essentialTests": [
        "lateralMovement",
        "reactionTest"
      ],
      "optionalTests": [
        "fiveTenFiveShuttleRun",
        "verticalJump",
        "flexibilityTest",
        "shoulderMobility",
        "singleLegBalance"
      ],
      "attributeWeights": {
        "lateralMovement": 0.25,
        "reactionTest": 0.25,
        "fiveTenFiveShuttleRun": 0.2,
        "verticalJump": 0.15,
        "shoulderMobility": 0.15
      },
      "rationale": "Badminton is characterized by explosive lunges, rapid court turnaround, split-second visual reaction time, and overhead shoulder mobility for smashes.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 41, 51-52",
        "Badminton World Federation (BWF) Sports Science Guidelines"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "basketball": {
      "sportId": "basketball",
      "sportName": "Basketball",
      "requiredDomains": [
        "Power",
        "Speed"
      ],
      "essentialTests": [
        "verticalJump",
        "fiveTenFiveShuttleRun"
      ],
      "optionalTests": [
        "thirtyMeterSprint",
        "standingLongJump",
        "medicineBallThrow",
        "beepTest",
        "heightTest"
      ],
      "attributeWeights": {
        "verticalJump": 0.3,
        "fiveTenFiveShuttleRun": 0.25,
        "thirtyMeterSprint": 0.2,
        "standingLongJump": 0.15,
        "beepTest": 0.1
      },
      "rationale": "Basketball demands superior vertical jump displacement for rebounding/shooting, multi-directional lateral court defense, and fast-break speed.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 56-58",
        "NBA Draft Combine Physical Profiling Standards"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "volleyball": {
      "sportId": "volleyball",
      "sportName": "Volleyball",
      "requiredDomains": [
        "Power",
        "Mobility"
      ],
      "essentialTests": [
        "verticalJump",
        "shoulderMobility"
      ],
      "optionalTests": [
        "standingLongJump",
        "lateralMovement",
        "fiveTenFiveShuttleRun",
        "squats",
        "reactionTest"
      ],
      "attributeWeights": {
        "verticalJump": 0.35,
        "standingLongJump": 0.2,
        "shoulderMobility": 0.2,
        "lateralMovement": 0.15,
        "reactionTest": 0.1
      },
      "rationale": "Volleyball emphasizes maximum approach vertical takeoff for spikes and blocks, glenohumeral flexibility for attack angles, and floor defense lateral quickness.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 223-226",
        "FIVB Technical Evaluation Manual"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "wrestling": {
      "sportId": "wrestling",
      "sportName": "Wrestling",
      "requiredDomains": [
        "Strength",
        "Core"
      ],
      "essentialTests": [
        "pushUps",
        "squats"
      ],
      "optionalTests": [
        "plank",
        "sitUps",
        "standingLongJump",
        "fiveTenFiveShuttleRun",
        "medicineBallThrow"
      ],
      "attributeWeights": {
        "pushUps": 0.25,
        "squats": 0.25,
        "plank": 0.2,
        "standingLongJump": 0.15,
        "sitUps": 0.15
      },
      "rationale": "Wrestling demands full-body isometric and concentric pressing power, lower-limb drive for takedowns, and dominant abdominal anti-extension under load.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 249-251",
        "United World Wrestling (UWW) Conditioning Science Guidelines"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "boxing": {
      "sportId": "boxing",
      "sportName": "Boxing",
      "requiredDomains": [
        "Power",
        "Reaction"
      ],
      "essentialTests": [
        "medicineBallThrow",
        "reactionTest"
      ],
      "optionalTests": [
        "pushUps",
        "plank",
        "thirtyMeterSprint",
        "fiveTenFiveShuttleRun",
        "endurance800m"
      ],
      "attributeWeights": {
        "medicineBallThrow": 0.3,
        "reactionTest": 0.25,
        "pushUps": 0.2,
        "plank": 0.15,
        "fiveTenFiveShuttleRun": 0.1
      },
      "rationale": "Boxing relies on rotational kinetic-chain power for punch delivery, split-second visual stimulus reaction, core rigidity, and upper body endurance.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 62-64, 74",
        "International Boxing Association (IBA) High Performance Guidelines"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "kabaddi": {
      "sportId": "kabaddi",
      "sportName": "Kabaddi",
      "requiredDomains": [
        "Power",
        "Core"
      ],
      "essentialTests": [
        "standingLongJump",
        "plank"
      ],
      "optionalTests": [
        "squats",
        "pushUps",
        "fiveTenFiveShuttleRun",
        "thirtyMeterSprint",
        "sitUps"
      ],
      "attributeWeights": {
        "standingLongJump": 0.25,
        "plank": 0.25,
        "squats": 0.2,
        "fiveTenFiveShuttleRun": 0.15,
        "pushUps": 0.15
      },
      "rationale": "Kabaddi requires sudden horizontal lunging power for ankle/thigh holds, immovable core rigidity during raids, and rapid change of direction.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 152-155",
        "International Kabaddi Federation (IKF) Conditioning Standards"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "kho-kho": {
      "sportId": "kho-kho",
      "sportName": "Kho-Kho",
      "requiredDomains": [
        "Speed",
        "Agility"
      ],
      "essentialTests": [
        "thirtyMeterSprint",
        "lateralMovement"
      ],
      "optionalTests": [
        "fiveTenFiveShuttleRun",
        "fourByTenShuttle",
        "standingLongJump",
        "reactionTest",
        "singleLegBalance"
      ],
      "attributeWeights": {
        "thirtyMeterSprint": 0.3,
        "lateralMovement": 0.25,
        "fiveTenFiveShuttleRun": 0.2,
        "standingLongJump": 0.15,
        "reactionTest": 0.1
      },
      "rationale": "Kho-Kho demands explosive zero-to-top speed acceleration, extreme turning agility around poles, low-center-of-gravity dodging, and quick reaction.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 217-219",
        "Kho Kho Federation of India Physical Assessment Standards"
      ],
      "reviewStatus": "provisional_evidence_based"
    },
    "athletics": {
      "sportId": "athletics",
      "sportName": "Athletics (Track & Field)",
      "requiredDomains": [
        "Speed",
        "Power"
      ],
      "essentialTests": [
        "thirtyMeterSprint",
        "standingLongJump"
      ],
      "optionalTests": [
        "verticalJump",
        "endurance1600m",
        "endurance800m",
        "sixHundredMeterRun",
        "medicineBallThrow",
        "pushUps"
      ],
      "subEvents": [
        {
          "subEventId": "athletics-sprints",
          "subEventName": "Track & Field (Sprints & Hurdles)",
          "attributeWeights": {
            "thirtyMeterSprint": 0.4,
            "fiftyMeterSprint": 0.25,
            "verticalJump": 0.2,
            "standingLongJump": 0.15
          },
          "essentialTests": [
            "thirtyMeterSprint"
          ]
        },
        {
          "subEventId": "athletics-distance",
          "subEventName": "Track & Field (Middle & Distance)",
          "attributeWeights": {
            "endurance1600m": 0.35,
            "endurance800m": 0.3,
            "sixHundredMeterRun": 0.2,
            "beepTest": 0.15
          },
          "essentialTests": [
            "endurance1600m",
            "endurance800m",
            "sixHundredMeterRun",
            "beepTest"
          ]
        },
        {
          "subEventId": "athletics-jumps",
          "subEventName": "Track & Field (Long Jump & High Jump)",
          "attributeWeights": {
            "standingLongJump": 0.35,
            "verticalJump": 0.3,
            "thirtyMeterSprint": 0.25,
            "flexibilityTest": 0.1
          },
          "essentialTests": [
            "standingLongJump",
            "verticalJump"
          ]
        },
        {
          "subEventId": "athletics-throwing",
          "subEventName": "Track & Field (Shot Put & Javelin)",
          "attributeWeights": {
            "medicineBallThrow": 0.4,
            "pushUps": 0.25,
            "squats": 0.2,
            "standingLongJump": 0.15
          },
          "essentialTests": [
            "medicineBallThrow"
          ]
        }
      ],
      "attributeWeights": {
        "thirtyMeterSprint": 0.25,
        "standingLongJump": 0.25,
        "verticalJump": 0.2,
        "endurance1600m": 0.15,
        "medicineBallThrow": 0.15
      },
      "rationale": "Athletics encompasses discrete energetic pathways: ATP-CP for sprinting and jumps, glycolytic for throwing and 800m, and oxidative for distance running.",
      "sources": [
        "SAI / Khelo India Talent Identification Protocols (May 2021) p. 5-12",
        "World Athletics Coaching Guidelines & Scoring Tables"
      ],
      "reviewStatus": "provisional_evidence_based"
    }
  },
  "testBenchmarks": {
    "thirtyMeterSprint": {
      "id": "thirtyMeterSprint",
      "name": "30m Sprint",
      "domain": "Speed",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 4.3,
        "good": 4.8,
        "average": 5.5
      },
      "female": {
        "excellent": 4.8,
        "good": 5.4,
        "average": 6
      }
    },
    "fiftyMeterSprint": {
      "id": "fiftyMeterSprint",
      "name": "50m Sprint (Standing Start)",
      "domain": "Speed",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 6.8,
        "good": 7.5,
        "average": 8.5
      },
      "female": {
        "excellent": 7.8,
        "good": 8.8,
        "average": 9.8
      }
    },
    "fiveTenFiveShuttleRun": {
      "id": "fiveTenFiveShuttleRun",
      "name": "5-10-5 Shuttle Run",
      "domain": "Agility",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 4.5,
        "good": 5,
        "average": 5.7
      },
      "female": {
        "excellent": 5,
        "good": 5.7,
        "average": 6.5
      }
    },
    "lateralMovement": {
      "id": "lateralMovement",
      "name": "Lateral Movement",
      "domain": "Agility",
      "unit": "cycles",
      "direction": "higher_is_better",
      "male": {
        "excellent": 46,
        "good": 42,
        "average": 38
      },
      "female": {
        "excellent": 50,
        "good": 46,
        "average": 42
      }
    },
    "verticalJump": {
      "id": "verticalJump",
      "name": "Vertical Jump",
      "domain": "Power",
      "unit": "cm",
      "direction": "higher_is_better",
      "male": {
        "excellent": 61,
        "good": 45.7,
        "average": 30.5
      },
      "female": {
        "excellent": 45.7,
        "good": 38.1,
        "average": 30.5
      }
    },
    "standingLongJump": {
      "id": "standingLongJump",
      "name": "Standing Long Jump",
      "domain": "Power",
      "unit": "m",
      "direction": "higher_is_better",
      "male": {
        "excellent": 1.83,
        "good": 1.52,
        "average": 1.22
      },
      "female": {
        "excellent": 1.52,
        "good": 1.22,
        "average": 0.91
      }
    },
    "pushUps": {
      "id": "pushUps",
      "name": "Push-Ups (Boys) / Modified Push-Ups (Girls)",
      "domain": "Strength",
      "unit": "reps",
      "direction": "higher_is_better",
      "male": {
        "excellent": 25,
        "good": 20,
        "average": 15
      },
      "female": {
        "excellent": 20,
        "good": 15,
        "average": 10
      }
    },
    "squats": {
      "id": "squats",
      "name": "Squats (30s)",
      "domain": "Strength",
      "unit": "reps",
      "direction": "higher_is_better",
      "male": {
        "excellent": 25,
        "good": 20,
        "average": 15
      },
      "female": {
        "excellent": 20,
        "good": 15,
        "average": 10
      }
    },
    "partialCurlUp": {
      "id": "partialCurlUp",
      "name": "Partial Curl-Up (30s)",
      "domain": "Core",
      "unit": "reps",
      "direction": "higher_is_better",
      "male": {
        "excellent": 25,
        "good": 20,
        "average": 14
      },
      "female": {
        "excellent": 22,
        "good": 16,
        "average": 10
      }
    },
    "plank": {
      "id": "plank",
      "name": "Plank",
      "domain": "Core",
      "unit": "s",
      "direction": "higher_is_better",
      "male": {
        "excellent": 120,
        "good": 60,
        "average": 30
      },
      "female": {
        "excellent": 90,
        "good": 45,
        "average": 25
      }
    },
    "singleLegBalance": {
      "id": "singleLegBalance",
      "name": "Single-Leg Balance (Flamingo)",
      "domain": "Balance",
      "unit": "s",
      "direction": "higher_is_better",
      "male": {
        "excellent": 50,
        "good": 35,
        "average": 20
      },
      "female": {
        "excellent": 50,
        "good": 35,
        "average": 20
      }
    },
    "flexibilityTest": {
      "id": "flexibilityTest",
      "name": "Sit & Reach (Flexibility)",
      "domain": "Mobility",
      "unit": "cm",
      "direction": "higher_is_better",
      "male": {
        "excellent": 15.2,
        "good": 10.1,
        "average": 5
      },
      "female": {
        "excellent": 14,
        "good": 10.1,
        "average": 5
      }
    },
    "shoulderMobility": {
      "id": "shoulderMobility",
      "name": "Shoulder Mobility",
      "domain": "Mobility",
      "unit": "cm",
      "direction": "lower_is_better",
      "male": {
        "excellent": 0,
        "good": 5,
        "average": 10
      },
      "female": {
        "excellent": 0,
        "good": 5,
        "average": 10
      }
    },
    "reactionTest": {
      "id": "reactionTest",
      "name": "Reaction Test",
      "domain": "Reaction",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 0.124,
        "good": 0.18,
        "average": 0.204
      },
      "female": {
        "excellent": 0.124,
        "good": 0.18,
        "average": 0.204
      }
    },
    "beepTest": {
      "id": "beepTest",
      "name": "Beep Test",
      "domain": "Endurance",
      "unit": "shuttles",
      "direction": "higher_is_better",
      "male": {
        "excellent": 85,
        "good": 60,
        "average": 40
      },
      "female": {
        "excellent": 70,
        "good": 50,
        "average": 30
      }
    },
    "sixHundredMeterRun": {
      "id": "sixHundredMeterRun",
      "name": "600m Run",
      "domain": "Endurance",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 150,
        "good": 180,
        "average": 225
      },
      "female": {
        "excellent": 180,
        "good": 210,
        "average": 255
      }
    },
    "bmiTest": {
      "id": "bmiTest",
      "name": "BMI Test (Body Composition)",
      "domain": "Health",
      "unit": "kg/m\u00b2",
      "direction": "higher_is_better",
      "male": {
        "excellent": 22.5,
        "good": 25,
        "average": 30
      },
      "female": {
        "excellent": 21.5,
        "good": 24,
        "average": 30
      }
    },
    "heightTest": {
      "id": "heightTest",
      "name": "Height Test (Anthropometrics)",
      "domain": "Anthropometrics",
      "unit": "cm",
      "direction": "higher_is_better",
      "male": {
        "excellent": 180,
        "good": 170,
        "average": 160
      },
      "female": {
        "excellent": 170,
        "good": 160,
        "average": 150
      }
    },
    "weightTest": {
      "id": "weightTest",
      "name": "Weight Test (Anthropometrics)",
      "domain": "Anthropometrics",
      "unit": "kg",
      "direction": "higher_is_better",
      "male": {
        "excellent": 70,
        "good": 60,
        "average": 50
      },
      "female": {
        "excellent": 60,
        "good": 50,
        "average": 45
      }
    },
    "medicineBallThrow": {
      "id": "medicineBallThrow",
      "name": "Medicine Ball Throw (Backward Overhead)",
      "domain": "Power",
      "unit": "m",
      "direction": "higher_is_better",
      "male": {
        "excellent": 7,
        "good": 5.5,
        "average": 4
      },
      "female": {
        "excellent": 6,
        "good": 4.5,
        "average": 3.5
      }
    },
    "fourByTenShuttle": {
      "id": "fourByTenShuttle",
      "name": "4x10m Shuttle Run",
      "domain": "Agility",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 10,
        "good": 11.2,
        "average": 12.8
      },
      "female": {
        "excellent": 10.8,
        "good": 12,
        "average": 13.5
      }
    },
    "sitUps": {
      "id": "sitUps",
      "name": "Sit-Ups (30/45s)",
      "domain": "Core",
      "unit": "reps",
      "direction": "higher_is_better",
      "male": {
        "excellent": 25,
        "good": 20,
        "average": 15
      },
      "female": {
        "excellent": 15,
        "good": 10,
        "average": 8
      }
    },
    "endurance800m": {
      "id": "endurance800m",
      "name": "800m Endurance Run (U12)",
      "domain": "Endurance",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 145,
        "good": 170,
        "average": 210
      },
      "female": {
        "excellent": 170,
        "good": 200,
        "average": 245
      }
    },
    "endurance1600m": {
      "id": "endurance1600m",
      "name": "1.6km Endurance Run (12+)",
      "domain": "Endurance",
      "unit": "s",
      "direction": "lower_is_better",
      "male": {
        "excellent": 360,
        "good": 450,
        "average": 570
      },
      "female": {
        "excellent": 450,
        "good": 540,
        "average": 690
      }
    },
    "lunges": {
      "id": "lunges",
      "name": "Forward Lunges (30s)",
      "domain": "Strength",
      "unit": "reps",
      "direction": "higher_is_better",
      "male": {
        "excellent": 22,
        "good": 18,
        "average": 14
      },
      "female": {
        "excellent": 20,
        "good": 16,
        "average": 12
      }
    },
    "jumpingJacks": {
      "id": "jumpingJacks",
      "name": "Jumping Jacks (30s)",
      "domain": "Agility",
      "unit": "reps",
      "direction": "higher_is_better",
      "male": {
        "excellent": 35,
        "good": 28,
        "average": 20
      },
      "female": {
        "excellent": 32,
        "good": 25,
        "average": 18
      }
    }
  },
  "dataSufficiency": {
    "minDistinctDomains": 2,
    "minCompletedTests": 2,
    "insufficientDataReason": "At least 2 distinct assessment domains must be completed to prevent speculative sport matching."
  }
};
export default canonicalRules;
