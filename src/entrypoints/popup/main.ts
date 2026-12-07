import { mount } from 'svelte';
import '../../ui/theme';
import '../shared/page-shell.css';
import Popup from './Popup.svelte';

const target = document.getElementById('app');
if (target) {
  mount(Popup, { target });
}
