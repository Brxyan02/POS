const FORBIDDEN = /\b(vuln\w*|exploit\w*|cve-?\d*|xss|csrf|sqli|sql injection|injection|rce|backdoor|bypass\w*|leak\w*|secret\w*|password\w*|token\w*|credential\w*)\b/i;

export default {
  extends: ["@commitlint/config-conventional"],
  plugins: [
    {
      rules: {
        "no-sensitive-words": ({ header, body }) => {
          const text = `${header ?? ""}\n${body ?? ""}`;
          const match = FORBIDDEN.exec(text);
          return [!match, `Commit message mentions "${match?.[0] ?? ""}". Describe the change without revealing security details.`];
        },
      },
    },
  ],
  rules: {
    "no-sensitive-words": [2, "always"],
    "header-max-length": [2, "always", 72],
  },
};
