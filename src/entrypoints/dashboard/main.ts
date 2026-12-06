import { mount } from 'svelte';
import App from './App.svelte';
import './dashboard.css';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Dashboard root element is missing');
}

mount(App, { target });
