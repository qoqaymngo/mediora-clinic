import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  { files: ['server/**/*.js', 'test/**/*.js'], languageOptions: { globals: globals.node } },
  { files: ['public/**/*.js'], languageOptions: { globals: globals.browser } }
];
