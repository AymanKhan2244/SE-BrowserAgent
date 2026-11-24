/*!
 * app.js - Todo List Application
 * -------------------------------------------------
 * Handles CRUD operations, UI rendering, and persistence
 * using browser localStorage.
 *
 * Author: Senior Full‑Stack Engineer
 * License: MIT
 */

'use strict';

/**
 * @typedef {Object} Todo
 * @property {string} id - Unique identifier.
 * @property {string} text - Todo description.
 * @property {boolean} completed - Completion status.
 */

/**
 * Main application module.
 * Encapsulated in an IIFE to avoid polluting the global scope.
 */
(() => {
  /** @type {string} Key used for localStorage */
  const STORAGE_KEY = 'todos';

  /** @type {Todo[]} In‑memory cache of todos */
  let todos = [];

  /** Cached DOM elements */
  const $todoForm = document.getElementById('todo-form');
  const $newTodoInput = document.getElementById('new-todo-input');
  const $addTodoBtn = document.getElementById('add-todo-btn');
  const $todoList = document.getElementById('todo-list');

  /**
   * Initialize the application.
   */
  function init() {
    try {
      loadTodos();
      renderTodos();
      bindEvents();
    } catch (err) {
      console.error('Failed to initialise Todo app:', err);
    }
  }

  /**
   * Load todos from localStorage into the in‑memory cache.
   */
  function loadTodos() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          todos = parsed;
        } else {
          console.warn('Invalid todos data in localStorage, resetting.');
          todos = [];
        }
      } catch (e) {
        console.warn('Corrupted todos data in localStorage, resetting.', e);
        todos = [];
      }
    } else {
      todos = [];
    }
  }

  /**
   * Persist the current todos array to localStorage.
   */
  function saveTodos() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    } catch (e) {
      console.error('Unable to save todos to localStorage:', e);
    }
  }

  /**
   * Render the todo list UI based on the current state.
   */
  function renderTodos() {
    // Clear existing list
    $todoList.innerHTML = '';

    if (todos.length === 0) {
      const emptyMsg = document.createElement('li');
      emptyMsg.className = 'empty';
      emptyMsg.textContent = 'No tasks yet. Add one above!';
      $todoList.appendChild(emptyMsg);
      return;
    }

    const fragment = document.createDocumentFragment();

    todos.forEach((todo) => {
      const li = document.createElement('li');
      li.dataset.id = todo.id;
      li.className = 'todo-item';
      if (todo.completed) li.classList.add('completed');

      // Checkbox
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = todo.completed;
      checkbox.className = 'toggle-complete';
      checkbox.title = 'Mark as complete';
      li.appendChild(checkbox);

      // Text span (editable on double‑click)
      const span = document.createElement('span');
      span.className = 'todo-text';
      span.textContent = todo.text;
      span.title = 'Double‑click to edit';
      li.appendChild(span);

      // Edit button (fallback for non‑editable browsers)
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'edit-btn';
      editBtn.textContent = 'Edit';
      editBtn.title = 'Edit task';
      li.appendChild(editBtn);

      // Delete button
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'delete-btn';
      deleteBtn.textContent = 'Delete';
      deleteBtn.title = 'Delete task';
      li.appendChild(deleteBtn);

      fragment.appendChild(li);
    });

    $todoList.appendChild(fragment);
  }

  /**
   * Bind UI events to handlers.
   */
  function bindEvents() {
    // Add new todo via button click
    $addTodoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      handleAddTodo();
    });

    // Add new todo via Enter key in input field
    $newTodoInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddTodo();
      }
    });

    // Event delegation for todo list actions
    $todoList.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      const li = target.closest('li.todo-item');
      if (!li) return;
      const id = li.dataset.id;
      if (!id) return;

      if (target.classList.contains('toggle-complete')) {
        toggleComplete(id);
      } else if (target.classList.contains('delete-btn')) {
        deleteTodo(id);
      } else if (target.classList.contains('edit-btn')) {
        editTodoPrompt(id);
      }
    });

    // Inline editing on double‑click of text
    $todoList.addEventListener('dblclick', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      if (!target.classList.contains('todo-text')) return;
      const li = target.closest('li.todo-item');
      if (!li) return;
      const id = li.dataset.id;
      if (!id) return;
      editTodoInline(id, target);
    });
  }

  /**
   * Create a new todo from the input field.
   */
  function handleAddTodo() {
    const text = $newTodoInput.value.trim();
    if (!text) {
      alert('Please enter a task description.');
      return;
    }

    const newTodo = {
      id: generateId(),
      text,
      completed: false,
    };

    todos.push(newTodo);
    saveTodos();
    renderTodos();
    $newTodoInput.value = '';
    $newTodoInput.focus();
  }

  /**
   * Generate a reasonably unique identifier.
   * @returns {string}
   */
  function generateId() {
    // Simple UUID‑like generator (not cryptographically strong)
    return `${Date.now().toString(36)}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Toggle completion status of a todo.
   * @param {string} id
   */
  function toggleComplete(id) {
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;
    todo.completed = !todo.completed;
    saveTodos();
    renderTodos();
  }

  /**
   * Delete a todo by id after user confirmation.
   * @param {string} id
   */
  function deleteTodo(id) {
    const index = todos.findIndex((t) => t.id === id);
    if (index === -1) return;
    const confirmed = confirm('Are you sure you want to delete this task?');
    if (!confirmed) return;
    todos.splice(index, 1);
    saveTodos();
    renderTodos();
  }

  /**
   * Prompt‑based editing of a todo's text.
   * @param {string} id
   */
  function editTodoPrompt(id) {
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;
    const newText = prompt('Edit task:', todo.text);
    if (newText === null) return; // Cancelled
    const trimmed = newText.trim();
    if (!trimmed) {
      alert('Task description cannot be empty.');
      return;
    }
    todo.text = trimmed;
    saveTodos();
    renderTodos();
  }

  /**
   * Inline editing of a todo's text.
   * Replaces the span with an input field temporarily.
   * @param {string} id
   * @param {HTMLElement} spanElement
   */
  function editTodoInline(id, spanElement) {
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-edit';
    input.value = todo.text;
    input.title = 'Press Enter to save, Esc to cancel';
    spanElement.replaceWith(input);
    input.focus();
    input.select();

    const finishEdit = (save) => {
      if (save) {
        const newVal = input.value.trim();
        if (newVal) {
          todo.text = newVal;
          saveTodos();
        } else {
          alert('Task description cannot be empty.');
        }
      }
      // Restore span
      const newSpan = document.createElement('span');
      newSpan.className = 'todo-text';
      newSpan.textContent = todo.text;
      newSpan.title = 'Double‑click to edit';
      input.replaceWith(newSpan);
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finishEdit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishEdit(false);
      }
    });

    // Click outside to save
    const onClickOutside = (e) => {
      if (!input.contains(e.target)) {
        finishEdit(true);
        document.removeEventListener('click', onClickOutside);
      }
    };
    setTimeout(() => document.addEventListener('click', onClickOutside), 0);
  }

  // Kick‑off the app
  document.addEventListener('DOMContentLoaded', init);
})();