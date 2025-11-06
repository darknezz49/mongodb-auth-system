const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const path = require('path');
const fs = require('fs'); // 新增：文件系统模块
const http = require('http'); // 新增：HTTP服务器
const { Server } = require('socket.io'); // 新增：Socket.io服务器

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});
const PORT = process.env.PORT || 3000;

// 新增：确保上传目录存在
const uploadsDir = path.join(__dirname, 'uploads');
const avatarsDir = path.join(uploadsDir, 'avatars');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);
if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir);

// 中间件
app.use(express.json({limit: '10mb'})); // 增加请求体大小限制以支持图片上传
app.use(cors());
app.use(express.static(__dirname));
app.use('/uploads', express.static(uploadsDir)); // 新增：提供上传文件的静态访问

// 连接到MongoDB
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/auth_system';
mongoose.connect(MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => console.log('成功连接到MongoDB'))
.catch(err => console.error('MongoDB连接错误:', err));

// 用户模型
const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    minlength: 3
  },
  email: {
    type: String,
    required: true,
    unique: true
  },
  password: {
    type: String,
    required: true,
    minlength: 6
  },
  profile: {
    firstName: String,
    lastName: String,
    bio: String,
    avatar: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const User = mongoose.model('User', userSchema);

// 游戏记录模型
const gameRecordSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  gameName: {
    type: String,
    required: true
  },
  score: {
    type: Number,
    required: true
  },
  playedAt: {
    type: Date,
    default: Date.now
  }
});

const GameRecord = mongoose.model('GameRecord', gameRecordSchema);

// 聊天消息模型
const chatMessageSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  username: {
    type: String,
    required: true
  },
  message: {
    type: String,
    required: true,
    maxlength: 500
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

// 页面路由
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'register.html'));
});

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('/profile', (req, res) => {
  res.sendFile(path.join(__dirname, 'profile.html'));
});

// 新增：游戏页面
app.get('/game', (req, res) => {
  res.sendFile(path.join(__dirname, 'game.html'));
});

// 新增：聊天页面
app.get('/chat', (req, res) => {
  res.sendFile(path.join(__dirname, 'chat.html'));
});

// API路由：用户注册
app.post('/api/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    
    console.log('收到注册请求:', { username, email });
    
    // 检查用户是否已存在
    const existingUser = await User.findOne({ 
      $or: [{ username }, { email }] 
    });
    
    if (existingUser) {
      return res.status(400).json({ 
        message: '用户名或邮箱已存在' 
      });
    }
    
    // 加密密码
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    
    // 创建新用户
    const newUser = new User({
      username,
      email,
      password: hashedPassword
    });
    
    await newUser.save();
    
    console.log('用户注册成功:', username);
    
    res.status(201).json({ 
      message: '用户注册成功',
      user: {
        id: newUser._id,
        username: newUser.username,
        email: newUser.email
      }
    });
  } catch (error) {
    console.error('注册错误:', error);
    res.status(500).json({ 
      message: '服务器错误，请稍后重试' 
    });
  }
});

// API路由：用户登录
app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    console.log('收到登录请求:', { username });
    
    // 查找用户
    const user = await User.findOne({ username });
    if (!user) {
      return res.status(400).json({ 
        message: '用户名或密码错误' 
      });
    }
    
    // 验证密码
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ 
        message: '用户名或密码错误' 
      });
    }
    
    console.log('用户登录成功:', username);
    
    // 登录成功
    res.json({ 
      message: '登录成功',
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        profile: user.profile
      }
    });
  } catch (error) {
    console.error('登录错误:', error);
    res.status(500).json({ 
      message: '服务器错误，请稍后重试' 
    });
  }
});

// API路由：获取用户信息
app.get('/api/user/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id, { password: 0 });
    if (!user) {
      return res.status(404).json({ message: '用户不存在' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: '服务器错误' });
  }
});

// API路由：更新用户信息
app.put('/api/user/:id', async (req, res) => {
  try {
    const { firstName, lastName, bio } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { 
        $set: { 
          'profile.firstName': firstName,
          'profile.lastName': lastName,
          'profile.bio': bio
        } 
      },
      { new: true }
    ).select('-password');
    
    res.json({ message: '用户信息已更新', user });
  } catch (error) {
    res.status(500).json({ message: '服务器错误' });
  }
});

// 新增：头像上传API路由
app.post('/api/upload-avatar', async (req, res) => {
  try {
    const { userId, imageData } = req.body;
    
    if (!userId || !imageData) {
      return res.status(400).json({ message: '用户ID和图片数据是必需的' });
    }
    
    // 验证用户存在
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: '用户不存在' });
    }
    
    // 处理base64图片数据
    const matches = imageData.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
      return res.status(400).json({ message: '无效的图片数据' });
    }
    
    const imageType = matches[1];
    const imageBuffer = Buffer.from(matches[2], 'base64');
    
    // 验证图片类型
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif'];
    if (!allowedTypes.includes(imageType)) {
      return res.status(400).json({ message: '只支持JPEG、PNG和GIF格式的图片' });
    }
    
    // 验证图片大小（最大2MB）
    if (imageBuffer.length > 2 * 1024 * 1024) {
      return res.status(400).json({ message: '图片大小不能超过2MB' });
    }
    
    // 删除旧头像文件
    if (user.profile && user.profile.avatar) {
      deleteOldAvatar(user.profile.avatar);
    }
    
    // 生成文件名
    const extension = imageType.split('/')[1];
    const filename = `avatar_${userId}_${Date.now()}.${extension}`;
    const filepath = path.join(avatarsDir, filename);
    
    // 保存图片文件
    fs.writeFileSync(filepath, imageBuffer);
    
    // 更新用户头像信息
    const avatarUrl = `/uploads/avatars/${filename}`;
    user.profile = user.profile || {};
    user.profile.avatar = avatarUrl;
    
    await user.save();
    
    res.json({ 
      message: '头像上传成功', 
      avatarUrl: avatarUrl 
    });
    
  } catch (error) {
    console.error('头像上传错误:', error);
    res.status(500).json({ message: '服务器错误，请稍后重试' });
  }
});

// 新增：删除旧头像文件
function deleteOldAvatar(avatarUrl) {
  if (avatarUrl && avatarUrl.startsWith('/uploads/avatars/')) {
    const filename = avatarUrl.split('/').pop();
    const filepath = path.join(avatarsDir, filename);
    
    if (fs.existsSync(filepath)) {
      try {
        fs.unlinkSync(filepath);
        console.log('已删除旧头像文件:', filename);
      } catch (error) {
        console.error('删除旧头像文件失败:', error);
      }
    }
  }
}

// 新增：保存游戏记录API
app.post('/api/game-record', async (req, res) => {
  try {
    const { userId, gameName, score } = req.body;
    
    const record = new GameRecord({
      userId,
      gameName,
      score
    });
    
    await record.save();
    
    res.json({ message: '游戏记录保存成功' });
  } catch (error) {
    console.error('保存游戏记录错误:', error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// 新增：获取用户游戏记录API
app.get('/api/game-records/:userId', async (req, res) => {
  try {
    const records = await GameRecord.find({ userId: req.params.userId })
      .sort({ playedAt: -1 })
      .limit(10);
    
    res.json(records);
  } catch (error) {
    console.error('获取游戏记录错误:', error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// API路由：获取所有用户（仅用于测试）
app.get('/api/users', async (req, res) => {
  try {
    const users = await User.find({}, { password: 0 });
    res.json(users);
  } catch (error) {
    console.error('获取用户错误:', error);
    res.status(500).json({ 
      message: '服务器错误，请稍后重试' 
    });
  }
});

// 新增：获取聊天记录API
app.get('/api/chat-messages', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const messages = await ChatMessage.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('userId', 'username profile.avatar')
      .lean();
    
    // 反转数组以按时间正序显示
    messages.reverse();
    res.json(messages);
  } catch (error) {
    console.error('获取聊天记录错误:', error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// Socket.io 实时聊天功能
const onlineUsers = new Map(); // 存储在线用户 {socketId: {userId, username, avatar}}

io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);

  // 用户加入聊天室
  socket.on('join-chat', async (userData) => {
    try {
      const { userId, username, avatar } = userData;
      onlineUsers.set(socket.id, { userId, username, avatar });
      
      // 通知其他用户有新用户加入
      socket.broadcast.emit('user-joined', { username });
      
      // 发送当前在线用户列表给新用户
      const usersList = Array.from(onlineUsers.values()).map(u => ({
        userId: u.userId,
        username: u.username,
        avatar: u.avatar
      }));
      socket.emit('online-users', usersList);
      
      // 广播更新后的在线用户列表
      io.emit('update-online-users', usersList);
      
      console.log(`${username} 加入聊天室`);
    } catch (error) {
      console.error('加入聊天室错误:', error);
    }
  });

  // 接收消息
  socket.on('send-message', async (messageData) => {
    try {
      const { userId, username, message } = messageData;
      
      // 验证消息内容
      if (!message || message.trim().length === 0) {
        socket.emit('error', { message: '消息不能为空' });
        return;
      }
      
      if (message.length > 500) {
        socket.emit('error', { message: '消息长度不能超过500字符' });
        return;
      }
      
      // 保存消息到数据库
      const chatMessage = new ChatMessage({
        userId,
        username,
        message: message.trim()
      });
      
      await chatMessage.save();
      
      // 获取用户头像
      const user = await User.findById(userId);
      const avatar = user?.profile?.avatar || null;
      
      // 广播消息给所有用户
      const messageObj = {
        _id: chatMessage._id,
        userId: userId.toString(),
        username,
        message: message.trim(),
        avatar,
        createdAt: chatMessage.createdAt
      };
      
      io.emit('receive-message', messageObj);
      console.log(`${username}: ${message}`);
    } catch (error) {
      console.error('发送消息错误:', error);
      socket.emit('error', { message: '发送消息失败' });
    }
  });

  // 用户断开连接
  socket.on('disconnect', () => {
    const userData = onlineUsers.get(socket.id);
    if (userData) {
      onlineUsers.delete(socket.id);
      
      // 广播更新后的在线用户列表
      const usersList = Array.from(onlineUsers.values()).map(u => ({
        userId: u.userId,
        username: u.username,
        avatar: u.avatar
      }));
      io.emit('update-online-users', usersList);
      
      console.log(`${userData.username} 离开聊天室`);
    }
  });
});

// 启动服务器
server.listen(PORT, () => {
  console.log(`服务器运行在端口 ${PORT}`);
  console.log(`登录页面: http://localhost:${PORT}`);
  console.log(`注册页面: http://localhost:${PORT}/register`);
  console.log(`仪表板: http://localhost:${PORT}/dashboard`);
  console.log(`个人资料: http://localhost:${PORT}/profile`);
  console.log(`游戏中心: http://localhost:${PORT}/game`);
  console.log(`聊天室: http://localhost:${PORT}/chat`);
  console.log(`上传目录: ${uploadsDir}`);
});