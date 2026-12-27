require('dotenv').config();

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const pool = require('./database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';
const SESSION_DURATION_SECONDS = 48 * 60 * 60; // 48 hours

if (isProduction) {
  app.set('trust proxy', 1);
}

const port = process.env.PORT || 3000;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    message: 'Too many login attempts. Please try again later.'
  }
});

if (!isProduction) {
  app.use(cors({
    origin: 'http://localhost:4200',
    credentials: true
  }));
}

app.use(express.json());
app.use(cookieParser());
app.use(helmet());

// ------------------------------------  SERVER  ------------------------------------

app.get('/api/health', (req, res) => {
  res.json({ message: 'API gifts available.' });
});

app.listen(port, () => {
  console.log(`API available on http://localhost:${port}`);
});

// ------------------------------------  END SERVER  ------------------------------------


// ------------------------------------  USERS  ------------------------------------

/**
 * Get all users credentials
 */
app.get('/api/users', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, name, surname, avatar
      FROM users
      ORDER BY id
    `);

    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: 'Error while getting users.'
    });
  }
});

/**
 * Create a new user
 */
app.post('/api/users', authenticateToken, async (req, res) => {
  try {

    const { name, surname, avatar, password } = req.body;

    const cleanName = name?.trim();
    const cleanSurname = surname?.trim();

    if (!cleanName || !cleanSurname || !password) {
      return res.status(400).json({
        message: 'Name, surname and password are required.'
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: 'The password must contain at least 8 characters.'
      });
    }

    const existingUser = await pool.query(
      `
          SELECT id
          FROM users
          WHERE name = $1 AND surname = $2
        `,
      [cleanName, cleanSurname]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        message: 'An account already exists with this name and surname.'
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `
          INSERT INTO users (
            name,
            surname,
            avatar,
            password_hash
          )
          VALUES ($1, $2, $3, $4)
        `,
      [
        cleanName,
        cleanSurname,
        avatar?.trim() || null,
        passwordHash
      ]
    );

    const createdUser = await pool.query(
      `
          SELECT
            id,
            name,
            surname,
            avatar
          FROM users
          WHERE id = $1
        `,
      [result.lastID]
    );

    return res.status(201).json(createdUser);
  } catch (error) {
      console.error('Unable to create user - full error:', error);
      console.error('PostgreSQL message:', error.message);
      console.error('PostgreSQL code:', error.code);
      console.error('PostgreSQL detail:', error.detail);

    return res.status(500).json({
      message: 'Unable to create the user.'
    });
  }
});

/**
 * Edit the user credentials and/or avatar
 */
app.patch('/api/users/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, surname, avatar, password } = req.body;

    const cleanName = name?.trim();
    const cleanSurname = surname?.trim();
    const cleanAvatar = avatar?.trim();

    const userCheck = await pool.query(
      'SELECT id FROM users WHERE id = $1',
      [id]
    );

    if (userCheck.rows.length === 0) {
      return res.status(404).json({
        message: 'User not found.'
      });
    }

    if (cleanName === '' || cleanSurname === '') {
      return res.status(400).json({
        message: 'Name and surname cannot be empty.'
      });
    }

    if (password && password.length < 8) {
      return res.status(400).json({
        message: 'The password must contain at least 8 characters.'
      });
    }

    if (cleanName && cleanSurname) {
      const existingUser = await pool.query(
        `
          SELECT id
          FROM users
          WHERE name = $1 AND surname = $2 AND id <> $3
        `,
        [cleanName, cleanSurname, id]
      );

      if (existingUser.rows.length > 0) {
        return res.status(409).json({
          message: 'An account already exists with this name and surname.'
        });
      }
    }

    let newPasswordHash = null;
    if (password && password.trim() !== '') {
      newPasswordHash = await bcrypt.hash(password, 12);
    }

    const updatedUser = await pool.query(
      `
        UPDATE users
        SET
          name = COALESCE($1, name),
          surname = COALESCE($2, surname),
          avatar = COALESCE($3, avatar),
          password_hash = COALESCE($4, password_hash)
        WHERE id = $5
        RETURNING id, name, surname, avatar
      `,
      [
        cleanName || null,
        cleanSurname || null,
        cleanAvatar || null,
        newPasswordHash,
        id
      ]
    );

    return res.status(200).json(updatedUser.rows[0]);

  } catch (error) {
    console.error('Unable to update user :', error);
    console.error('PostgreSQL message:', error.message);
    console.error('PostgreSQL code:', error.code);
    console.error('PostgreSQL detail:', error.detail);

    return res.status(500).json({
      message: 'Unable to update the user.'
    });
  }
});

/**
 * Get one user credentials
 */
app.get('/api/users/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `
        SELECT id, name, surname, avatar
        FROM users
        WHERE id = $1
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'User not found.'
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: 'Unable to retrieve the user.'
    });
  }
});

// ------------------------------------  END USERS  ------------------------------------


// ------------------------------------  GIFTS  ------------------------------------

/**
 * Gets all the user's gifts
 */
app.get('/api/users/:userId/gifts', authenticateToken, async (req, res) => {
  const { userId } = req.params;

  try {
    const result = await pool.query(
      `
        SELECT
          g.id,
          g.name,
          g.brand,
          g.price,
          g.comment,
          g.url,
          g.photo,
          g.reserved,
          g.archived
        FROM gifts g
        WHERE g.user_id = $1 AND (NOT g.archived OR g.user_id = $2)
        ORDER BY g.id
      `,
      [userId, req.user.userId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: 'Error while getting gifts.'
    });
  }
});

/**
 * Add a new gift to the user
 */
app.post('/api/users/:userId/gifts', authenticateToken, async (req, res) => {
  const { userId } = req.params;
  const { name, brand, price, comment, url, photo } = req.body;

  if (!name || !name.trim() || !price) {
    return res.status(400).json({
      message: 'Each gifts required a name and price.'
    });
  }

  try {
    const userResult = await pool.query(
      'SELECT id FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        message: 'User not found.'
      });
    }

    const result = await pool.query(
      `
        INSERT INTO gifts (name, brand, price, comment, url, photo, user_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, name, brand, price, comment, url, photo, user_id, archived
      `,
      [
        name.trim(),
        brand?.trim() || null,
        price || null,
        comment?.trim() || null,
        url?.trim() || null,
        photo?.trim() || null,
        userId
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: 'Unable to create gift.'
    });
  }
});

/**
 * Delete a gift from the user
 */
app.delete('/api/users/:userId/gifts', authenticateToken, async (req, res) => {
  const { userId } = req.params;

  const giftId = req.query.giftId;

  if (!giftId) {
    return res.status(400).json({ error: "The giftId is required." });
  }

  try {
    const result = await pool.query(
      "DELETE FROM gifts WHERE id = $1 AND user_id = $2 RETURNING id",
      [giftId, userId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Gift not found or not belonging to this user." });
    }

    res.status(200).json({ message: "Gift deleted", id: result.rows[0].id });
  } catch (error) {
    console.error("Deletion error:", error);
    res.status(500).json({ error: "Server Error." });
  }
});

/**
 * Reserve a gift of some user
 */
app.patch('/api/users/:userId/gifts/reserve', authenticateToken, async (req, res) => {
  const { userId } = req.params;
  const giftId = req.query.giftId;
  const { reserved } = req.body;

  if (!giftId) {
    return res.status(400).json({ message: "The giftId is required." });
  }

  if (typeof reserved !== 'boolean') {
    return res.status(400).json({ message: "The 'reserved' value must be a boolean." });
  }

  try {
    const result = await pool.query(
      `
        UPDATE gifts
        SET reserved = $1
        WHERE id = $2 AND user_id = $3 AND NOT archived
        RETURNING id, name, reserved, archived
      `,
      [reserved, giftId, userId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Gift not found or not belonging to this user." });
    }

    res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error("Reserving error:", error);
    res.status(500).json({ message: "Server Error." });
  }
});

/**
 * Archive or restore a gift on your own page
 */
app.patch('/api/users/:userId/gifts/archive', authenticateToken, async (req, res) => {
  const { userId } = req.params;
  const giftId = req.query.giftId;
  const archived = req.body?.archived;

  if (String(req.user.userId) !== userId) {
    return res.status(403).json({ message: "You can only archive or restore your own gifts." });
  }

  if (typeof giftId !== 'string' || !/^[0-9]+$/.test(giftId)) {
    return res.status(400).json({ message: "A valid giftId is required." });
  }

  if (typeof archived !== 'boolean') {
    return res.status(400).json({ message: "The 'archived' value must be a boolean." });
  }

  try {
    const result = await pool.query(
      `
        UPDATE gifts
        SET archived = $1, reserved = false
        WHERE id = $2 AND user_id = $3 AND archived <> $1
          AND (NOT $1 OR reserved IS NOT TRUE OR $4)
        RETURNING id, name, archived, reserved
      `,
      [archived, giftId, userId, req.body.confirmReservation === true]
    );

    if (result.rowCount === 0) {
      const gift = await pool.query(
        'SELECT archived, reserved FROM gifts WHERE id = $1 AND user_id = $2',
        [giftId, userId]
      );

      if (!gift.rowCount) {
        return res.status(404).json({ message: "Gift not found." });
      }

      if (archived && !gift.rows[0].archived && gift.rows[0].reserved) {
        return res.status(409).json({ message: "This gift is reserved." });
      }

      return res.json(gift.rows[0]);
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error("Archive error:", error);
    res.status(500).json({ message: "Server Error." });
  }
});

/**
 * Edit a gift of the user
 */
app.patch('/api/users/:userId/gifts', authenticateToken, async (req, res) => {
  const { userId } = req.params;
  const giftId = req.query.giftId;
  const { name, brand, price, comment, url, photo } = req.body;

  if(!name || !name.trim() || !price) {
    return res.status(400).json({ message: "Gift require name and price." });
  }

  if (!giftId) {
    return res.status(400).json({ message: "The giftId is required." });
  }

  try {
    const result = await pool.query(
      `
        UPDATE gifts
        SET name = $1, brand = $2, price = $3, comment = $4, url = $5, photo = $6
        WHERE id = $7 AND user_id = $8
        RETURNING id, name, brand, price, comment, url, photo, reserved, archived
      `,
      [name, brand, price, comment, url, photo, giftId, userId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Gift not found or not belonging to this user." });
    }

    res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error("Update gift error:", error);
    res.status(500).json({ message: "Server Error." });
  }
});

// ------------------------------------  END GIFTS  ------------------------------------


// ------------------------------------  AUTHENTIFICATION  ------------------------------------

/**
 * Check if the user got authorizations
 */
function authenticateToken(req, res, next) {
  const token = req.cookies.token;

  if (!token) {
    return res.status(401).json({
      message: 'Authentication required.'
    });
  }

  try {
    const user = jwt.verify(token, process.env.JWT);
    let currentTime = Math.floor(Date.now() / 1000);
    let timeLeft = user.exp - currentTime;
    if(timeLeft > 0 && timeLeft <= 600) {
      const newExp = user.exp + 1800;

      const renewedToken = jwt.sign(
        {
          userId: user.userId,
          name: user.name,
          surname: user.surname,
          exp: newExp
        },
        process.env.JWT,
      );

      res.cookie('token', renewedToken, {
        httpOnly: true,
        secure: isProduction,
        sameSite: 'lax',
        maxAge: (newExp - currentTime) * 1000,
      });
    }
    req.user = user;

    next();
  } catch (error) {
    return res.status(401).json({
      message: 'Invalid or expired token.'
    });
  }
}

/**
 * Check credentials to log the user and generate its token
 */
app.post('/api/login', loginLimiter, async (req, res) => {
  try {
    const { name, surname, password } = req.body;

    const cleanName = name?.trim();
    const cleanSurname = surname?.trim();

    if (!cleanName || !cleanSurname || !password) {
      return res.status(400).json({
        message: 'Name, surname and password are required.'
      });
    }

    const result = await pool.query(
      `
        SELECT id, name, surname, avatar, password_hash
        FROM users
        WHERE name = $1 AND surname = $2
      `,
      [cleanName, cleanSurname]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({
        message: 'Invalid credentials.'
      });
    }

    const passwordIsValid = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordIsValid) {
      return res.status(401).json({
        message: 'Invalid credentials.'
      });
    }

    const token = jwt.sign(
      {
        userId: user.id,
        name: user.name,
        surname: user.surname
      },
      process.env.JWT,
      {
        expiresIn: SESSION_DURATION_SECONDS
      }
    );

    res.cookie('token', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: SESSION_DURATION_SECONDS * 1000,
    });

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        surname: user.surname,
        avatar: user.avatar
      }
    });
  } catch (error) {
    console.error('Unable to log in:', error);

    return res.status(500).json({
      message: 'Unable to log in.'
    });
  }
});

/**
 * Log out the user and delete its token
 */
app.post('/api/logout', (req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax'
  });

  return res.status(204).end();
});

// ------------------------------------  END AUTHENTIFICATION  ------------------------------------
