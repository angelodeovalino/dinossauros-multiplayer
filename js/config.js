export const firebaseConfig = {
  apiKey: "AIzaSyBIcXeL30VzG--PhMwZpOTvpwLTZBbdJog",
  authDomain: "dinossauros-multiplayer.firebaseapp.com",
  databaseURL: "https://dinossauros-multiplayer-default-rtdb.firebaseio.com/",
  projectId: "dinossauros-multiplayer",
  storageBucket: "dinossauros-multiplayer.firebasestorage.app",
  messagingSenderId: "704545618038",
  appId: "1:704545618038:web:7d7590d43f0a8e7b4a8757"
};

export const WORLD_SIZE = 240; // Tamanho da arena 3D (-120 a +120)

export function firebaseReady() {
  return (
    firebaseConfig.apiKey !== "COLE_SUA_API_KEY" &&
    firebaseConfig.projectId !== "SEU_PROJETO" &&
    firebaseConfig.databaseURL !== "COLE_AQUI_A_URL_DO_REALTIME_DATABASE"
  );
}