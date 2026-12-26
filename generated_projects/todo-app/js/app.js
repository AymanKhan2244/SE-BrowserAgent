import TodoModel from './todo-model.js';
import TodoView from './todo-view.js';
import TodoController from './todo-controller.js';

/**
 * Bootstraps the Todo application by instantiating the model, view,
 * and controller, then wiring them together.
 */
function init() {
  const model = new TodoModel();
  const view = new TodoView();
  new TodoController({ model, view });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}