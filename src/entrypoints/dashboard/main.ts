import { mount } from 'svelte';
import '../../ui/theme';
import App from './App.svelte';
import './dashboard.css';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Dashboard root element is missing');
}

mount(App, { target });
