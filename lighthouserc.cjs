module.exports = {
  ci: {
    collect: {
      startServerCommand: "bun scripts/test-server.ts",
      startServerReadyPattern: "Listening",
      url: ["http://127.0.0.1:3102/", "http://127.0.0.1:3102/bd/ja/encore-une-tasse"],
      numberOfRuns: 3,
      settings: { onlyCategories: ["performance"], chromeFlags: "--no-sandbox" },
    },
    assert: {
      assertions: {
        "largest-contentful-paint": ["error", { maxNumericValue: 2500, aggregationMethod: "median" }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.1, aggregationMethod: "median" }],
      },
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
