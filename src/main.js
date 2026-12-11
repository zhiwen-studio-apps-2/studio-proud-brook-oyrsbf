import './styles.css';

const app = document.querySelector('#app');
const heading = document.createElement('h1');
heading.textContent = 'Your Studio app';
app.replaceChildren(heading);
