module.exports = {
  plugins: [
    require("@fullhuman/postcss-purgecss")({
      content: ["./assets/js/*.js", "./content/**/*.md", "./layouts/**/*.html"],
    }),
  ],
};
