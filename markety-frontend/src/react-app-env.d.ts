/// <reference types="react-scripts" />

// Allow CSS side-effect imports (e.g. import './App.css')
declare module '*.css' {
  const styles: { [className: string]: string };
  export default styles;
}
