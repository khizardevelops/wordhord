import { mount } from 'svelte';
import '../../ui/theme';
import '../shared/page-shell.css';
import Options from './Options.svelte';

const target = document.getElementById('app');
if (target) {
  mount(Options, { target });
}
