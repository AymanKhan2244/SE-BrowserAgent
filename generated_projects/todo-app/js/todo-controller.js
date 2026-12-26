import TodoModel from './todo-model.js';
import TodoView from './todo-view.js';

/**
 * Wires user input events to model and view updates.
 * Coordinates the flow between TodoModel and TodoView.
 */
class TodoController {
  /**
   * @param {Object} [options]
   * @param {TodoModel} [options.model] - Injected model instance
   * @param {TodoView} [options.view] - Injected view instance
   */
  constructor({ model = new TodoModel(), view = new TodoView() } = {}) {
    if (!(model instanceof TodoModel)) {
      throw new TypeError('TodoController: options.model must be an instance of TodoModel');
    }
    if (!(view instanceof TodoView)) {
      throw new TypeError('TodoController: options.view must be an instance of TodoView');
    }

    this._model = model;
    this._view = view;

    this._bindEvents();
    this._render();
  }

  _bindEvents() {
    this._view.bindAddTodo((text) => this._onAddTodo(text));
    this._view.bindToggleTodo((id) => this._onToggleTodo(id));
    this._view.bindDeleteTodo((id) => this._onDeleteTodo(id));
  }

  _onAddTodo(text) {
    try {
      this._model.add(text);
      this._render();
    } catch (error) {
      console.error(`TodoController: failed to add todo "${text}"`, error);
    }
  }

  _onToggleTodo(id) {
    const updated = this._model.toggle(id);
    if (updated !== null) {
      this._render();
    }
  }

  _onDeleteTodo(id) {
    const removed = this._model.delete(id);
    if (removed) {
      this._render();
    }
  }

  _render() {
    const todos = this._model.getAll();
    this._view.render(todos);
  }
}

export default TodoController;