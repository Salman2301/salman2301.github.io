import '@ui-sdk/core/layer.css';
import 'virtual:windi.css';
import { mount } from 'svelte';
import App from './App.svelte';

export default mount(App, {
  target: document.getElementById('app') ?? document.body,
});
